import 'server-only';
import { randomUUID } from 'node:crypto';
import { AKUN_PERAN, MAX_SNAPSHOTS } from '@/data/constants';
import {
  analisisMatrixSheet,
  evaluasiSemuaBerkas,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import { parseXlsxBufferToSheets } from '@/lib/excel-io';
import { pullMatrixFromAppsScript } from '@/lib/google-sheets-bridge';
import {
  parseAppsScriptWebAppUrl,
  parseGoogleSheetsUrl,
} from '@/lib/google-sheets-url';
import { logInfo, logWarn } from '@/lib/logger';
import {
  acquireSyncLock,
  buildShellMeta,
  loadServerState,
  logBerkasAudit,
  releaseSyncLock,
  replaceAllBerkasTransactional,
  saveConfigOnly,
  updateSyncRuntimeMeta,
} from '@/lib/server-store';
import { hitungRingkasanTemuanSync } from '@/lib/sync-summary';
import { formatWaktuWib } from '@/lib/time-wib';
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

let localSyncInFlight: Promise<AutoSyncResult> | null = null;

async function runAutoSyncInternal(options?: {
  force?: boolean;
  trigger?: 'AUTO' | 'MANUAL' | 'CRON';
}): Promise<AutoSyncResult> {
  const trigger = options?.trigger ?? 'AUTO';
  const force = Boolean(options?.force);

  const state = await loadServerState({ includeSnapshots: false, bypassCache: true });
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

  const lockOwner = `${trigger}:${randomUUID()}`;
  const acquired = await acquireSyncLock(lockOwner, 180_000);
  if (!acquired) {
    logInfo('sheets_sync.skipped_locked', { trigger });
    return {
      ok: true,
      skipped: true,
      reason: 'locked',
      message: 'Sinkronisasi Google Sheets sedang diproses oleh permintaan lain.',
      shellMeta: buildShellMeta(state),
    };
  }

  try {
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
        const parsedWb = await parseXlsxBufferToSheets(fetched.buffer);
        const sheets = parsedWb.sheetNames;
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
              const rows = parsedWb.matrices[s] || [];
              const hdr = (rows[0] || []).map((h) => normalisasiNamaTeks(h));
              return (hdr.includes('BERKAS') || hdr.includes('NO BERKAS')) && hdr.includes('POSISI');
            }) || sheets[0];
        }
        matrix = parsedWb.matrices[targetSheet] || [];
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
      const statusMsg = `${trigger === 'MANUAL' ? 'Sync manual' : 'Auto-sync'} gagal: ${errMsg} (${waktuWib})`.slice(
        0,
        240
      );
      logWarn('sheets_sync.fetch_failed', { trigger, reason: errMsg });
      const failedConfig: SimonConfig = {
        ...state.config,
        googleSheet: {
          ...gsCfg,
          lastAutoSyncAtISO: nowISO,
          statusSinkronTerakhir: statusMsg,
        },
      };
      await updateSyncRuntimeMeta(
        { lastSyncAt: now, lastStatusMessage: statusMsg },
        failedConfig
      ).catch(() => undefined);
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
      const statusMsg = `Auto-sync ditolak: ${analisis.alasan} (${waktuWib})`.slice(0, 240);
      logWarn('sheets_sync.rejected_schema', { trigger, reason: analisis.alasan });
      const failedConfig: SimonConfig = {
        ...state.config,
        googleSheet: {
          ...gsCfg,
          lastAutoSyncAtISO: nowISO,
          statusSinkronTerakhir: statusMsg,
        },
      };
      await updateSyncRuntimeMeta(
        { lastSyncAt: now, lastStatusMessage: statusMsg },
        failedConfig
      ).catch(() => undefined);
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

      const statusMsg = `${
        trigger === 'MANUAL' ? 'Cek Sheets' : 'Auto-sync'
      }: Data sudah mutakhir (${waktuWib})`;
      const updatedGs: GoogleSheetConfig = {
        ...gsCfg,
        url: nextCleanedUrl,
        terakhirTarik: waktuWib,
        lastAutoSyncAtISO: nowISO,
        statusSinkronTerakhir: statusMsg,
      };
      const nextConfig: SimonConfig = {
        ...state.config,
        googleSheet: updatedGs,
        laporanSyncTerakhir: syncedLaporan,
      };
      await Promise.all([
        saveConfigOnly(nextConfig),
        updateSyncRuntimeMeta({
          lastSyncAt: now,
          lastPullText: waktuWib,
          lastStatusMessage: statusMsg,
          lastContentHash: contentHash,
        }),
      ]);
      logInfo('sheets_sync.unchanged', { trigger, jumlahValid: state.daftarBerkas.length });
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
    const labelPrefix = trigger === 'MANUAL' ? 'Sync Sheets' : 'Auto-Sync Sheets';
    const newSnapshot = {
      id: idBaru,
      waktu: waktuWib,
      namaFile: `${fileLabel} (${labelPrefix})`,
      pengunggah:
        trigger === 'CRON'
          ? 'Sistem Cron (Auto-Sync)'
          : `${AKUN_PERAN.ADMIN.nama} (${labelPrefix})`,
      jumlahValid: evaluated.length,
      daftarBerkasSnapshot: evaluated,
    };

    const laporanSyncTerakhir = buildLaporanSyncFromPratinjau(pratinjau, {
      id: idBaru,
      waktuISO: nowISO,
      waktuTeks: waktuWib,
      sumber: trigger === 'MANUAL' ? 'MANUAL_SYNC' : 'AUTO_SYNC',
      fileLabel,
      jumlahValid: evaluated.length,
      sudahDitinjau: totalMasalah === 0,
    });

    const statusMsg = `${labelPrefix}: ${evaluated.length.toLocaleString(
      'id-ID'
    )} berkas disinkronkan (${waktuWib})`;
    const nextGsCfg: GoogleSheetConfig = {
      ...gsCfg,
      url: nextCleanedUrl,
      terakhirTarik: waktuWib,
      lastAutoSyncAtISO: nowISO,
      lastSyncedContentHash: contentHash,
      statusSinkronTerakhir: statusMsg,
    };

    const nextConfig: SimonConfig = {
      ...state.config,
      petugasDikenal: nextDikenal,
      versiUnggahanAktif: idBaru,
      googleSheet: nextGsCfg,
      laporanSyncTerakhir,
    };

    await replaceAllBerkasTransactional({
      config: nextConfig,
      daftarBerkas: evaluated,
      updatedBy: trigger === 'CRON' ? 'cron-sheets-sync' : 'admin-sheets-sync',
      newSnapshot,
      maxSnapshots: MAX_SNAPSHOTS,
      syncRuntimePatch: {
        lastSyncAt: now,
        lastPullText: waktuWib,
        lastStatusMessage: statusMsg,
        lastContentHash: contentHash,
      },
    });

    await logBerkasAudit({
      berkasId: 'SYNC_SHEETS',
      diubahOleh: trigger === 'CRON' ? 'cron-sheets-sync' : 'admin',
      peran: trigger === 'CRON' ? 'SYSTEM' : 'ADMIN',
      keterangan: `${labelPrefix} menerapkan ${evaluated.length} berkas (versi ${idBaru})`,
    });

    const nextState = {
      config: nextConfig,
      daftarBerkas: evaluated,
      riwayatUnggahan: [
        { ...newSnapshot, punyaSnapshot: true, daftarBerkasSnapshot: [] },
        ...state.riwayatUnggahan,
      ].slice(0, MAX_SNAPSHOTS),
    };

    logInfo('sheets_sync.applied', {
      trigger,
      versiId: idBaru,
      jumlahValid: evaluated.length,
      totalMasalah,
    });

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
  } finally {
    await releaseSyncLock(lockOwner);
  }
}

/**
 * Menjalankan sinkronisasi otomatis Google Sheets dengan deduplikasi lokal + distributed lock DB.
 */
export async function jalankanAutoSyncGoogleSheets(options?: {
  force?: boolean;
  trigger?: 'AUTO' | 'MANUAL' | 'CRON';
}): Promise<AutoSyncResult> {
  if (localSyncInFlight) return localSyncInFlight;
  localSyncInFlight = runAutoSyncInternal(options).finally(() => {
    localSyncInFlight = null;
  });
  return localSyncInFlight;
}
