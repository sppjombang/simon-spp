import { BULAN_ID } from '@/data/constants';
import { parseAppsScriptWebAppUrl } from '@/lib/google-sheets-url';
import type {
  BerkasRecord,
  GoogleSheetConfig,
  SheetSyncStatusResult,
} from '@/types/simon';

const SINGLE_SYNC_TIMEOUT_MS = 12_000;
const BULK_SYNC_TIMEOUT_MS = 28_000;

export interface BridgeBerkasPayload {
  id: string;
  rowExcel?: number;
  berkas: string;
  noBerkas: string;
  tahun: string;
  noBerkasUkur: string;
  nonUkur: string;
  nama: string;
  desa: string;
  kecamatan: string;
  permohonan: string;
  namaPU: string;
  tglSPKISO: string;
  tglSetorPUISO: string;
  namaPG: string;
  korsubTematikISO: string;
  korsubSurveiISO: string;
  kasiISO: string;
  posisiAsli: string;
  tanggalPosisiISO: string;
  keterangan: string;
}

export interface BridgePingResponse {
  ok: boolean;
  message?: string;
  spreadsheetName?: string;
  sheetName?: string;
  sheetNames?: string[];
  totalRows?: number;
}

export interface BridgePullResponse {
  ok: boolean;
  message?: string;
  spreadsheetName?: string;
  sheetName?: string;
  sheetNames?: string[];
  matrix?: unknown[][];
}

interface BridgeMutationResponse {
  ok: boolean;
  message?: string;
  action?: 'inserted' | 'updated' | 'deleted' | 'noop' | 'not_found';
  rowExcel?: number;
  skippedFormulas?: number;
}

export function formatWaktuWib(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return `${String(wib.getUTCDate()).padStart(2, '0')} ${
    BULAN_ID[wib.getUTCMonth()]
  } ${wib.getUTCFullYear()}, ${String(wib.getUTCHours()).padStart(2, '0')}:${String(
    wib.getUTCMinutes()
  ).padStart(2, '0')} WIB`;
}

export function isTwoWayBridgeConfigured(cfg?: GoogleSheetConfig | null): boolean {
  return Boolean(
    cfg &&
      cfg.mode === 'TWO_WAY_APPS_SCRIPT' &&
      cfg.appsScriptUrl &&
      cfg.bridgeToken
  );
}

export function isTwoWayAutoPushEnabled(cfg?: GoogleSheetConfig | null): boolean {
  return isTwoWayBridgeConfigured(cfg) && cfg?.autoPushKelola !== false;
}

export function applySheetSyncMeta(
  prevCfg: GoogleSheetConfig,
  sync: SheetSyncStatusResult,
  label: string
): GoogleSheetConfig {
  const waktu = formatWaktuWib(new Date());
  if (sync.ok) {
    return {
      ...prevCfg,
      terakhirKirim: waktu,
      statusSinkronTerakhir: `${label}: ${sync.message || 'Tersinkron ke Sheets'} (${waktu})`,
    };
  }
  return {
    ...prevCfg,
    statusSinkronTerakhir: `Gagal ${label.toLowerCase()}: ${
      sync.message || 'Koneksi gagal'
    } (${waktu})`,
  };
}

export function serializeBerkasForBridge(b: BerkasRecord): BridgeBerkasPayload {
  return {
    id: b.id,
    ...(typeof b.rowExcel === 'number' && Number.isFinite(b.rowExcel)
      ? { rowExcel: b.rowExcel }
      : {}),
    berkas: b.berkas || '',
    noBerkas: b.noBerkas || '',
    tahun: b.tahun || '',
    noBerkasUkur: b.noBerkasUkur || '',
    nonUkur: b.nonUkur || '',
    nama: b.nama || '',
    desa: b.desa || '',
    kecamatan: b.kecamatanAsli || (b.kecamatan === '-' ? '' : b.kecamatan) || '',
    permohonan: b.permohonan === '-' ? '' : b.permohonan || '',
    namaPU: b.namaPU || '',
    tglSPKISO: b.tglSPKISO || '',
    tglSetorPUISO: b.tglSetorPUISO || '',
    namaPG: b.namaPG || '',
    korsubTematikISO: b.korsubTematikISO || '',
    korsubSurveiISO: b.korsubSurveiISO || '',
    kasiISO: b.kasiISO || '',
    posisiAsli: b.posisiAsli || '',
    tanggalPosisiISO: b.tanggalPosisiISO || '',
    keterangan: b.keterangan || '',
  };
}

async function callAppsScriptBridge<T extends { ok?: boolean; message?: string }>(
  rawUrl: string,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<{ ok: true; data: T } | { ok: false; message: string; status?: number }> {
  const parsedUrl = parseAppsScriptWebAppUrl(rawUrl);
  if (!parsedUrl.ok) {
    return { ok: false, message: parsedUrl.message, status: 400 };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(parsedUrl.data.cleanedUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
    if (isTimeout) {
      return {
        ok: false,
        status: 504,
        message: 'Waktu tunggu koneksi ke Web App Google Apps Script habis.',
      };
    }
    return {
      ok: false,
      status: 502,
      message: 'Gagal menghubungi Web App Google Apps Script. Periksa URL dan koneksi server.',
    };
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
    return {
      ok: false,
      status: 403,
      message:
        'Web App Apps Script memerlukan izin publik. Di Apps Script klik Deploy → Manage deployments → Edit → ubah "Who has access" menjadi "Anyone", lalu deploy ulang.',
    };
  }

  const rawText = await res.text();
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    return {
      ok: false,
      status: 502,
      message:
        'Respons Apps Script bukan JSON valid. Pastikan deployment Web App diatur ke "Execute as: Me" dan "Who has access: Anyone".',
    };
  }

  let json: T;
  try {
    json = JSON.parse(trimmed) as T;
  } catch {
    return {
      ok: false,
      status: 502,
      message: 'Gagal mengurai respons JSON dari Google Apps Script.',
    };
  }

  if (!res.ok || json.ok === false) {
    return {
      ok: false,
      status: res.ok ? 400 : res.status,
      message:
        json.message ||
        `Google Apps Script menolak permintaan (HTTP ${res.status}).`,
    };
  }

  return { ok: true, data: json };
}

export async function pingAppsScriptBridge(cfg: {
  appsScriptUrl: string;
  bridgeToken: string;
  namaSheet?: string;
}): Promise<
  | {
      ok: true;
      spreadsheetName: string;
      sheetName: string;
      sheetNames: string[];
      totalRows: number;
    }
  | { ok: false; message: string; status?: number }
> {
  const res = await callAppsScriptBridge<BridgePingResponse>(
    cfg.appsScriptUrl,
    {
      token: cfg.bridgeToken,
      action: 'ping',
      sheetName: cfg.namaSheet || '',
    },
    SINGLE_SYNC_TIMEOUT_MS
  );
  if (!res.ok) return res;
  return {
    ok: true,
    spreadsheetName: res.data.spreadsheetName || 'Google Sheets',
    sheetName: res.data.sheetName || cfg.namaSheet || 'OPNAME',
    sheetNames: Array.isArray(res.data.sheetNames) ? res.data.sheetNames : [],
    totalRows: Number(res.data.totalRows || 0),
  };
}

export async function pullMatrixFromAppsScript(cfg: {
  appsScriptUrl: string;
  bridgeToken: string;
  namaSheet?: string;
}): Promise<
  | {
      ok: true;
      spreadsheetName: string;
      sheetName: string;
      sheetNames: string[];
      matrix: unknown[][];
    }
  | { ok: false; message: string; status?: number }
> {
  const res = await callAppsScriptBridge<BridgePullResponse>(
    cfg.appsScriptUrl,
    {
      token: cfg.bridgeToken,
      action: 'pull',
      sheetName: cfg.namaSheet || '',
    },
    BULK_SYNC_TIMEOUT_MS
  );
  if (!res.ok) return res;
  if (!Array.isArray(res.data.matrix)) {
    return {
      ok: false,
      status: 502,
      message: 'Data matrix dari Apps Script kosong atau tidak lengkap.',
    };
  }
  return {
    ok: true,
    spreadsheetName: res.data.spreadsheetName || 'Google Sheets',
    sheetName: res.data.sheetName || cfg.namaSheet || 'OPNAME',
    sheetNames: Array.isArray(res.data.sheetNames) ? res.data.sheetNames : [],
    matrix: res.data.matrix,
  };
}

export async function syncUpdateBerkasToSheets(
  cfg: GoogleSheetConfig,
  berkas: BerkasRecord,
  options?: {
    prevBerkas?: string;
    prevNoBerkas?: string;
    prevTahun?: string;
    prevNoBerkasUkur?: string;
    prevNonUkur?: string;
    prevNama?: string;
    fields?: string[];
  }
): Promise<SheetSyncStatusResult> {
  if (!cfg.appsScriptUrl || !cfg.bridgeToken) {
    return { attempted: false, ok: false, message: 'Bridge 2 arah belum dikonfigurasi.' };
  }

  const res = await callAppsScriptBridge<BridgeMutationResponse>(
    cfg.appsScriptUrl,
    {
      token: cfg.bridgeToken,
      action: 'update_berkas',
      allowInsert: false,
      sheetName: cfg.namaSheet || '',
      prevBerkas: options?.prevBerkas || '',
      prevNoBerkas: options?.prevNoBerkas || '',
      prevTahun: options?.prevTahun || '',
      prevNoBerkasUkur: options?.prevNoBerkasUkur || '',
      prevNonUkur: options?.prevNonUkur || '',
      prevNama: options?.prevNama || '',
      ...(options?.fields ? { fields: options.fields } : {}),
      record: serializeBerkasForBridge(berkas),
    },
    SINGLE_SYNC_TIMEOUT_MS
  );

  if (!res.ok) {
    if (/aksi tidak dikenali.*update_berkas/i.test(res.message)) {
      return {
        attempted: true,
        ok: false,
        message:
          'Skrip Google Apps Script perlu diperbarui agar edit hanya memperbarui baris asli tanpa menambah duplikat. Salin ulang kode Apps Script terbaru di menu Impor & Sinkronisasi lalu Deploy ulang (Manage deployments → Edit → New version).',
      };
    }
    return { attempted: true, ok: false, message: res.message };
  }

  if (res.data.action === 'inserted') {
    return {
      attempted: true,
      ok: false,
      action: 'inserted',
      rowExcel: res.data.rowExcel,
      message:
        'Apps Script masih memakai versi lama yang menambah baris baru. Perbarui & deploy ulang skrip Apps Script.',
    };
  }

  if (res.data.action === 'not_found') {
    return {
      attempted: true,
      ok: false,
      action: 'not_found',
      message:
        res.data.message ||
        'Baris berkas tidak ditemukan di Google Sheets (tidak ditambahkan baris baru).',
    };
  }

  return {
    attempted: true,
    ok: true,
    action: res.data.action || 'updated',
    rowExcel: typeof res.data.rowExcel === 'number' ? res.data.rowExcel : berkas.rowExcel,
    message: 'Tersinkron ke Google Sheets',
  };
}

export async function syncUpsertBerkasToSheets(
  cfg: GoogleSheetConfig,
  berkas: BerkasRecord,
  options?: { prevBerkas?: string; fields?: string[] }
): Promise<SheetSyncStatusResult> {
  if (!cfg.appsScriptUrl || !cfg.bridgeToken) {
    return { attempted: false, ok: false, message: 'Bridge 2 arah belum dikonfigurasi.' };
  }

  const res = await callAppsScriptBridge<BridgeMutationResponse>(
    cfg.appsScriptUrl,
    {
      token: cfg.bridgeToken,
      action: 'upsert_berkas',
      allowInsert: true,
      sheetName: cfg.namaSheet || '',
      prevBerkas: options?.prevBerkas || '',
      ...(options?.fields ? { fields: options.fields } : {}),
      record: serializeBerkasForBridge(berkas),
    },
    SINGLE_SYNC_TIMEOUT_MS
  );

  if (!res.ok) {
    return { attempted: true, ok: false, message: res.message };
  }

  return {
    attempted: true,
    ok: true,
    action: res.data.action || 'updated',
    rowExcel: typeof res.data.rowExcel === 'number' ? res.data.rowExcel : berkas.rowExcel,
    message:
      res.data.action === 'inserted'
        ? 'Ditambahkan ke baris baru Google Sheets'
        : 'Tersinkron ke Google Sheets',
  };
}

export async function syncDeleteBerkasFromSheets(
  cfg: GoogleSheetConfig,
  berkas: BerkasRecord
): Promise<SheetSyncStatusResult> {
  if (!cfg.appsScriptUrl || !cfg.bridgeToken) {
    return { attempted: false, ok: false, message: 'Bridge 2 arah belum dikonfigurasi.' };
  }

  const res = await callAppsScriptBridge<BridgeMutationResponse>(
    cfg.appsScriptUrl,
    {
      token: cfg.bridgeToken,
      action: 'delete_berkas',
      sheetName: cfg.namaSheet || '',
      record: {
        id: berkas.id,
        rowExcel: berkas.rowExcel,
        berkas: berkas.berkas,
        noBerkas: berkas.noBerkas,
        tahun: berkas.tahun,
        noBerkasUkur: berkas.noBerkasUkur,
        nonUkur: berkas.nonUkur,
      },
    },
    SINGLE_SYNC_TIMEOUT_MS
  );

  if (!res.ok) {
    return { attempted: true, ok: false, message: res.message };
  }

  return {
    attempted: true,
    ok: true,
    action: res.data.action || 'deleted',
    rowExcel: res.data.rowExcel,
    message:
      res.data.action === 'deleted'
        ? 'Baris dihapus dari Google Sheets'
        : 'Baris tidak ditemukan di Google Sheets (tidak ada yang dihapus)',
  };
}
