import { AKUN_PERAN, BULAN_ID, MAX_SNAPSHOTS } from '@/data/constants';
import {
  analisisMatrixSheet,
  evaluasiSemuaBerkas,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import {
  formatWaktuWib,
  pullMatrixFromAppsScript,
} from '@/lib/google-sheets-bridge';
import {
  parseAppsScriptWebAppUrl,
  parseGoogleSheetsUrl,
} from '@/lib/google-sheets-url';
import {
  buildShellMeta,
  loadServerState,
  saveConfigOnly,
  saveServerState,
} from '@/lib/server-store';
import { hitungRingkasanTemuanSync } from '@/lib/sync-summary';
import type {
  BerkasRecord,
  GoogleSheetConfig,
  LaporanTemuanSync,
  PratinjauImport,
  SimonConfig,
} from '@/types/simon';

const MAX_SHEET_BYTES = 15 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 25_000;

export class GoogleSheetFetchError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sanitizeDisplayName(raw: string): string {
  return raw
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 120);
}

function extractFilenameFromDisposition(header: string | null, fallbackId: string): string {
  let rawName = '';
  if (header) {
    const utf8Match = /filename\*\s*=\s*(?:UTF-8|utf-8)?'[^']*'([^;\r\n]+)/i.exec(header);
    if (utf8Match?.[1]) {
      const cleaned = utf8Match[1].replace(/^['"]+|['"]+$/g, '').trim();
      try {
        rawName = sanitizeDisplayName(decodeURIComponent(cleaned));
      } catch {
        rawName = sanitizeDisplayName(cleaned);
      }
    }
    if (!rawName) {
      const quotedMatch = /filename\s*=\s*"([^"\r\n]+)"/i.exec(header);
      const plainMatch = /filename\s*=\s*([^;\r\n]+)/i.exec(header);
      const candidate = quotedMatch?.[1] ?? plainMatch?.[1] ?? '';
      rawName = sanitizeDisplayName(candidate);
    }
  }

  if (!rawName) {
    rawName = `Google Sheets (${fallbackId.slice(0, 8)}).xlsx`;
  }

  if (/^Google Sheets\s*[—-]/i.test(rawName)) {
    return rawName;
  }
  return `Google Sheets — ${rawName}`;
}

/**
 * Mengunduh file `.xlsx` dari link publik Google Spreadsheets dengan proteksi ukuran, tipe, dan timeout.
 */
export async function fetchGoogleSheetXlsxBuffer(rawUrl: string): Promise<{
  buffer: ArrayBuffer;
  displayFileName: string;
  cleanedUrl: string;
  terakhirTarik: string;
}> {
  const parsed = parseGoogleSheetsUrl(rawUrl);
  if (!parsed.ok) {
    throw new GoogleSheetFetchError(parsed.message, 400, 'INVALID_URL');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(parsed.data.exportUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/octet-stream, */*',
        'User-Agent': 'SIMON-SPP-Monitor/1.0',
      },
    });
  } catch (fetchErr) {
    const isTimeout =
      fetchErr instanceof Error &&
      (fetchErr.name === 'AbortError' || /abort|timeout/i.test(fetchErr.message));
    if (isTimeout) {
      throw new GoogleSheetFetchError(
        'Waktu tunggu pengambilan file dari Google Sheets habis. Coba beberapa saat lagi atau ekspor manual menjadi .xlsx.',
        504,
        'TIMEOUT'
      );
    }
    throw new GoogleSheetFetchError(
      'Tidak dapat terhubung ke server Google Spreadsheets. Periksa koneksi internet server lalu coba lagi.',
      502,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }

  const finalUrl = res.url || '';
  if (
    finalUrl.includes('accounts.google.com') ||
    finalUrl.includes('/ServiceLogin') ||
    res.status === 401 ||
    res.status === 403
  ) {
    throw new GoogleSheetFetchError(
      'Google Spreadsheets masih bersifat privat (memerlukan login Google). Di Google Sheets klik "Bagikan (Share)" → ubah Akses umum menjadi "Siapa saja yang memiliki link" (Pengakses lihat saja / Viewer), lalu coba lagi.',
      403,
      'PRIVATE_SHEET'
    );
  }

  if (res.status === 404) {
    throw new GoogleSheetFetchError(
      'File Google Spreadsheets tidak ditemukan. Pastikan link sudah benar dan file belum dihapus.',
      404,
      'NOT_FOUND'
    );
  }

  if (!res.ok) {
    throw new GoogleSheetFetchError(
      `Gagal mengambil file dari Google Sheets (HTTP ${res.status}). Coba beberapa saat lagi.`,
      502
    );
  }

  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLen = Number(contentLengthHeader);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_SHEET_BYTES) {
      throw new GoogleSheetFetchError(
        'Ukuran file Google Sheets melebihi batas 15 MB.',
        413,
        'TOO_LARGE'
      );
    }
  }

  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0) {
    throw new GoogleSheetFetchError('File dari Google Sheets kosong.', 400, 'EMPTY');
  }
  if (buf.byteLength > MAX_SHEET_BYTES) {
    throw new GoogleSheetFetchError(
      'Ukuran file Google Sheets melebihi batas 15 MB.',
      413,
      'TOO_LARGE'
    );
  }

  const bytes = new Uint8Array(buf);
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') || !isZip) {
    throw new GoogleSheetFetchError(
      'Respons dari Google bukan file spreadsheet (.xlsx). Pastikan link mengarah ke Google Spreadsheets yang aksesnya sudah dibuka ("Siapa saja yang memiliki link — Pengakses lihat saja / Viewer").',
      400,
      'NOT_XLSX'
    );
  }

  return {
    buffer: buf,
    displayFileName: extractFilenameFromDisposition(
      res.headers.get('content-disposition'),
      parsed.data.id
    ),
    cleanedUrl: parsed.data.cleanedUrl,
    terakhirTarik: formatWaktuWib(new Date()),
  };
}

function formatWibDateTime(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')} ${
    BULAN_ID[d.getMonth()]
  } ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')} WIB`;
}

async function computeSyncContentHash(
  records: BerkasRecord[],
  cfg: SimonConfig
): Promise<string> {
  const canonical = {
    rules: {
      pemetaan: cfg.tabelPemetaanStatus,
      alias: cfg.tabelNamaPetugas,
    },
    rows: records.map((b) => [
      b.noBerkas,
      b.tahun,
      b.noBerkasUkur,
      b.nonUkur,
      b.nama,
      b.desa,
      b.kecamatanAsli,
      b.permohonan,
      b.namaPU,
      b.tglSPKISO,
      b.tglSetorPUISO,
      b.namaPG,
      b.korsubTematikISO,
      b.korsubSurveiISO,
      b.kasiISO,
      b.posisiAsli,
      b.tanggalPosisiISO ?? '',
      b.keterangan,
      b.alihmediaSU,
    ]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(canonical));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

export function hitungJumlahTemuanBermasalah(laporan?: LaporanTemuanSync | null): number {
  return hitungRingkasanTemuanSync(laporan).total;
}

function buildLaporanSyncFromPratinjau(
  pratinjau: PratinjauImport,
  meta: {
    id: string;
    waktuISO: string;
    waktuTeks: string;
    sumber: LaporanTemuanSync['sumber'];
    fileLabel: string;
    jumlahValid: number;
    sudahDitinjau: boolean;
  }
): LaporanTemuanSync {
  return {
    id: meta.id,
    waktuISO: meta.waktuISO,
    waktuTeks: meta.waktuTeks,
    sumber: meta.sumber,
    namaFile: meta.fileLabel,
    jumlahValid: meta.jumlahValid,
    barisKosongDilewati: pratinjau.barisKosongDilewati,
    barisErrorDilewati: pratinjau.barisErrorDilewati,
    berkasHilangCount: pratinjau.berkasHilangCount,
    totalDuplikat: pratinjau.daftarDuplikat.length,
    totalAnomaliJanggal: pratinjau.daftarAnomaliJanggal.length,
    totalNamaBaru: pratinjau.namaBaruList.length,
    daftarDuplikat: pratinjau.daftarDuplikat.slice(0, 200),
    daftarAnomaliJanggal: pratinjau.daftarAnomaliJanggal.slice(0, 250),
    namaBaruList: pratinjau.namaBaruList.slice(0, 100),
    sudahDitinjau: meta.sudahDitinjau,
  };
}

export interface AutoSyncResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  changed?: boolean;
  jumlahValid?: number;
  message?: string;
  laporanSyncTerakhir?: LaporanTemuanSync | null;
  shellMeta?: ReturnType<typeof buildShellMeta>;
}

let syncInFlight: Promise<AutoSyncResult> | null = null;

async function runAutoSyncInternal(options?: {
  force?: boolean;
  trigger?: 'AUTO' | 'MANUAL' | 'CRON';
}): Promise<AutoSyncResult> {
  const trigger = options?.trigger ?? 'AUTO';
  const force = Boolean(options?.force);

  const state = await loadServerState();
  const gsCfg = state.config.googleSheet;
  if (!gsCfg) {
    return {
      ok: false,
      skipped: true,
      reason: 'unconfigured',
      message: 'Koneksi Google Spreadsheets belum dikonfigurasi.',
    };
  }

  if (!force && !gsCfg.autoSyncEnabled) {
    return {
      ok: true,
      skipped: true,
      reason: 'disabled',
      shellMeta: buildShellMeta(state),
    };
  }

  const intervalMinutes = Math.max(1, gsCfg.autoSyncIntervalMinutes ?? 15);
  if (!force && gsCfg.lastAutoSyncAtISO) {
    const lastMs = Date.parse(gsCfg.lastAutoSyncAtISO);
    if (Number.isFinite(lastMs) && Date.now() - lastMs < intervalMinutes * 60_000) {
      return {
        ok: true,
        skipped: true,
        reason: 'cooldown',
        shellMeta: buildShellMeta(state),
      };
    }
  }

  const now = new Date();
  const nowISO = now.toISOString();
  const waktuWib = formatWaktuWib(now);
  let matrix: unknown[][] = [];
  let fileLabel = '';
  let nextCleanedUrl = gsCfg.url;

  try {
    if (gsCfg.mode === 'TWO_WAY_APPS_SCRIPT' && gsCfg.appsScriptUrl && gsCfg.bridgeToken) {
      const parsedScript = parseAppsScriptWebAppUrl(gsCfg.appsScriptUrl);
      if (!parsedScript.ok) {
        return { ok: false, message: parsedScript.message };
      }
      const pulled = await pullMatrixFromAppsScript({
        appsScriptUrl: parsedScript.data.cleanedUrl,
        bridgeToken: gsCfg.bridgeToken,
        namaSheet: gsCfg.namaSheet || '',
      });
      if (!pulled.ok) {
        throw new GoogleSheetFetchError(pulled.message, pulled.status || 502);
      }
      matrix = pulled.matrix;
      fileLabel = `Google Sheets — ${pulled.spreadsheetName} (${pulled.sheetName})`;
    } else if (gsCfg.url) {
      const fetched = await fetchGoogleSheetXlsxBuffer(gsCfg.url);
      nextCleanedUrl = fetched.cleanedUrl;
      const XLSX = await import('xlsx');
      const wb = XLSX.read(new Uint8Array(fetched.buffer), {
        type: 'array',
        cellDates: false,
      });
      const sheets = wb.SheetNames || [];
      if (sheets.length === 0) {
        throw new GoogleSheetFetchError('Workbook Google Sheets kosong.', 400);
      }
      const preferredTrim = String(gsCfg.namaSheet || '').trim();
      let targetSheet: string | undefined;
      if (preferredTrim) {
        targetSheet = sheets.find((s) => s.trim().toLowerCase() === preferredTrim.toLowerCase());
      }
      if (!targetSheet) {
        targetSheet = sheets.find((s) => s.trim().toUpperCase() === 'OPNAME');
      }
      if (!targetSheet) {
        targetSheet =
          sheets.find((s) => {
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[s], {
              header: 1,
              raw: true,
              defval: '',
            }) as unknown[][];
            const hdr = (rows[0] || []).map((h) => normalisasiNamaTeks(h));
            return (hdr.includes('BERKAS') || hdr.includes('NO BERKAS')) && hdr.includes('POSISI');
          }) || sheets[0];
      }
      matrix = XLSX.utils.sheet_to_json(wb.Sheets[targetSheet], {
        header: 1,
        raw: true,
        defval: '',
      }) as unknown[][];
      fileLabel = fetched.displayFileName;
    } else {
      return {
        ok: false,
        skipped: true,
        reason: 'unconfigured',
        message: 'URL Google Spreadsheets belum diatur.',
      };
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gagal menarik data dari Google Sheets.';
    const failedConfig: SimonConfig = {
      ...state.config,
      googleSheet: {
        ...gsCfg,
        lastAutoSyncAtISO: nowISO,
        statusSinkronTerakhir: `${trigger === 'MANUAL' ? 'Sync manual' : 'Auto-sync'} gagal: ${errMsg} (${waktuWib})`.slice(0, 240),
      },
    };
    await saveConfigOnly(failedConfig).catch(() => undefined);
    return {
      ok: false,
      message: errMsg,
      shellMeta: buildShellMeta({ ...state, config: failedConfig }),
    };
  }

  const ctx = {
    tabelPemetaanStatus: state.config.tabelPemetaanStatus,
    tabelNamaPetugas: state.config.tabelNamaPetugas,
    petugasDikenal: new Set(state.config.petugasDikenal),
  };

  const analisis = analisisMatrixSheet(matrix, fileLabel, state.daftarBerkas, ctx);
  if (!analisis.ok) {
    const failedConfig: SimonConfig = {
      ...state.config,
      googleSheet: {
        ...gsCfg,
        lastAutoSyncAtISO: nowISO,
        statusSinkronTerakhir: `Auto-sync ditolak: ${analisis.alasan} (${waktuWib})`.slice(0, 240),
      },
    };
    await saveConfigOnly(failedConfig).catch(() => undefined);
    return {
      ok: false,
      message: analisis.alasan,
      shellMeta: buildShellMeta({ ...state, config: failedConfig }),
    };
  }

  const { pratinjau } = analisis;
  const totalMasalah =
    pratinjau.daftarDuplikat.length +
    pratinjau.daftarAnomaliJanggal.length +
    pratinjau.namaBaruList.length +
    pratinjau.barisErrorDilewati;
  const contentHash = await computeSyncContentHash(pratinjau.hasilBerkasBaruOnly, state.config);
  const unchanged =
    Boolean(gsCfg.lastSyncedContentHash) &&
    gsCfg.lastSyncedContentHash === contentHash &&
    state.daftarBerkas.length === pratinjau.hasilBerkasBaruOnly.length;

  if (unchanged) {
    const existingLaporan = state.config.laporanSyncTerakhir;
    const syncedLaporan: LaporanTemuanSync = existingLaporan
      ? {
          ...existingLaporan,
          totalDuplikat: pratinjau.daftarDuplikat.length,
          totalAnomaliJanggal: pratinjau.daftarAnomaliJanggal.length,
          totalNamaBaru: pratinjau.namaBaruList.length,
        }
      : buildLaporanSyncFromPratinjau(pratinjau, {
          id: state.config.versiUnggahanAktif || `sync-${Date.now()}`,
          waktuISO: nowISO,
          waktuTeks: waktuWib,
          sumber: trigger === 'MANUAL' ? 'MANUAL_SYNC' : 'AUTO_SYNC',
          fileLabel,
          jumlahValid: state.daftarBerkas.length,
          sudahDitinjau: totalMasalah === 0,
        });

    const updatedGs: GoogleSheetConfig = {
      ...gsCfg,
      url: nextCleanedUrl,
      terakhirTarik: waktuWib,
      lastAutoSyncAtISO: nowISO,
      statusSinkronTerakhir: `${
        trigger === 'MANUAL' ? 'Cek Sheets' : 'Auto-sync'
      }: Data sudah mutakhir (${waktuWib})`,
    };
    const nextConfig: SimonConfig = {
      ...state.config,
      googleSheet: updatedGs,
      laporanSyncTerakhir: syncedLaporan,
    };
    await saveConfigOnly(nextConfig);
    return {
      ok: true,
      changed: false,
      jumlahValid: state.daftarBerkas.length,
      message: 'Data Google Sheets sudah paling mutakhir (tidak ada perubahan).',
      laporanSyncTerakhir: syncedLaporan,
      shellMeta: buildShellMeta({ ...state, config: nextConfig }),
    };
  }

  const evaluated = evaluasiSemuaBerkas(structuredClone(pratinjau.hasilBerkasBaruOnly), ctx);
  const setDikenal = new Set<string>();
  evaluated.forEach((b) => {
    if (b.statusStandar === 'Diproses SPP') {
      if (b.petugas && b.petugas !== '-') setDikenal.add(normalisasiNamaTeks(b.petugas));
      if (b.posisiAsli) setDikenal.add(normalisasiNamaTeks(b.posisiAsli));
    }
  });
  const nextDikenal = Array.from(setDikenal);

  const idBaru = `v-${Date.now()}`;
  const waktuLabel = formatWibDateTime(now);
  const labelPrefix = trigger === 'MANUAL' ? 'Sync Sheets' : 'Auto-Sync Sheets';
  const nextRiwayat = [
    {
      id: idBaru,
      waktu: waktuLabel,
      namaFile: `${fileLabel} (${labelPrefix})`,
      pengunggah:
        trigger === 'CRON'
          ? 'Sistem Cron (Auto-Sync)'
          : `${AKUN_PERAN.ADMIN.nama} (${labelPrefix})`,
      jumlahValid: evaluated.length,
      daftarBerkasSnapshot: structuredClone(evaluated),
    },
    ...state.riwayatUnggahan,
  ].slice(0, MAX_SNAPSHOTS);

  const laporanSyncTerakhir = buildLaporanSyncFromPratinjau(pratinjau, {
    id: idBaru,
    waktuISO: nowISO,
    waktuTeks: waktuWib,
    sumber: trigger === 'MANUAL' ? 'MANUAL_SYNC' : 'AUTO_SYNC',
    fileLabel,
    jumlahValid: evaluated.length,
    sudahDitinjau: totalMasalah === 0,
  });

  const nextGsCfg: GoogleSheetConfig = {
    ...gsCfg,
    url: nextCleanedUrl,
    terakhirTarik: waktuWib,
    lastAutoSyncAtISO: nowISO,
    lastSyncedContentHash: contentHash,
    statusSinkronTerakhir: `${labelPrefix}: ${evaluated.length.toLocaleString(
      'id-ID'
    )} berkas disinkronkan (${waktuWib})`,
  };

  const nextState = {
    config: {
      ...state.config,
      petugasDikenal: nextDikenal,
      versiUnggahanAktif: idBaru,
      googleSheet: nextGsCfg,
      laporanSyncTerakhir,
    },
    daftarBerkas: evaluated,
    riwayatUnggahan: nextRiwayat,
  };

  await saveServerState(nextState);

  return {
    ok: true,
    changed: true,
    jumlahValid: evaluated.length,
    message:
      totalMasalah > 0
        ? `Sinkronisasi berhasil (${evaluated.length.toLocaleString(
            'id-ID'
          )} berkas). Ditemukan ${totalMasalah.toLocaleString('id-ID')} catatan untuk ditinjau.`
        : `Sinkronisasi berhasil (${evaluated.length.toLocaleString('id-ID')} berkas, tanpa kendala).`,
    laporanSyncTerakhir,
    shellMeta: buildShellMeta(nextState),
  };
}

/**
 * Menjalankan sinkronisasi otomatis Google Sheets dengan deduplikasi proses paralel (in-flight lock).
 */
export async function jalankanAutoSyncGoogleSheets(options?: {
  force?: boolean;
  trigger?: 'AUTO' | 'MANUAL' | 'CRON';
}): Promise<AutoSyncResult> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = runAutoSyncInternal(options).finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}
