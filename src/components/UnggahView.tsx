'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import type { ShellMeta } from '@/components/AppShell';
import {
  analisisMatrixSheet,
  AturanPemetaanContext,
  normalisasiNamaTeks,
  parseCsvTeks,
} from '@/lib/berkas-engine';
import { generateAppsScriptBridgeCode } from '@/lib/google-apps-script-template';
import {
  parseAppsScriptWebAppUrl,
  parseGoogleSheetsUrl,
} from '@/lib/google-sheets-url';
import type {
  BerkasRecord,
  GoogleSheetConfig,
  GoogleSheetSyncMode,
  LaporanTemuanSync,
  ModeImpor,
  Peran,
  PratinjauImport,
} from '@/types/simon';

interface UnggahViewProps {
  peran: Peran;
  daftarBerkasLama: BerkasRecord[];
  aturanCtx: AturanPemetaanContext;
  initialGoogleSheet?: GoogleSheetConfig | null;
  laporanSyncTerakhir?: LaporanTemuanSync | null;
  onGoogleSheetSaved?: (cfg: GoogleSheetConfig | null) => void;
  onSyncApplied?: (
    shellMeta?: ShellMeta,
    options?: { fromManual?: boolean; changed?: boolean }
  ) => void;
  onBukaTinjauSync?: () => void;
  onKembaliPantau: () => void;
  onResetOpnameBawaan: () => void;
  onTerapkanUnggahan: (pratinjau: PratinjauImport, modeImpor: ModeImpor) => void;
  onToast: (msg: string) => void;
}

function decodeHeaderSafe(val: string | null): string {
  if (!val) return '';
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function generateRandomBridgeToken(): string {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `simon_${out}`;
}

export default function UnggahView({
  peran,
  daftarBerkasLama,
  aturanCtx,
  initialGoogleSheet = null,
  laporanSyncTerakhir = null,
  onGoogleSheetSaved,
  onSyncApplied,
  onBukaTinjauSync,
  onKembaliPantau,
  onResetOpnameBawaan,
  onTerapkanUnggahan,
  onToast,
}: UnggahViewProps) {
  const [dragOver, setDragOver] = useState(false);
  const [workbookAktif, setWorkbookAktif] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [remoteBridgePullActive, setRemoteBridgePullActive] = useState(false);
  const [namaFileMenunggu, setNamaFileMenunggu] = useState<string>('');
  const [penolakan, setPenolakan] = useState<{
    namaFile: string;
    alasan: string;
    headerDitemukan: string[];
  } | null>(null);
  const [pratinjauImport, setPratinjauImport] = useState<PratinjauImport | null>(null);
  const [modeImpor, setModeImpor] = useState<ModeImpor>('GANTI_PENUH');

  const [gsMode, setGsMode] = useState<GoogleSheetSyncMode>(() =>
    initialGoogleSheet?.mode === 'ONE_WAY_URL' && !initialGoogleSheet.appsScriptUrl
      ? 'ONE_WAY_URL'
      : 'TWO_WAY_APPS_SCRIPT'
  );
  const [gsUrl, setGsUrl] = useState(initialGoogleSheet?.url ?? '');
  const [gsSheetName, setGsSheetName] = useState(initialGoogleSheet?.namaSheet ?? '');
  const [gsSimpanLink, setGsSimpanLink] = useState(true);

  const [appsScriptUrl, setAppsScriptUrl] = useState(initialGoogleSheet?.appsScriptUrl ?? '');
  const [bridgeToken, setBridgeToken] = useState(initialGoogleSheet?.bridgeToken ?? '');
  const [autoPushKelola, setAutoPushKelola] = useState(
    initialGoogleSheet?.autoPushKelola !== false
  );
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(
    Boolean(initialGoogleSheet?.autoSyncEnabled)
  );
  const [autoSyncIntervalMinutes, setAutoSyncIntervalMinutes] = useState(
    initialGoogleSheet?.autoSyncIntervalMinutes ?? 15
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [confirmPushAll, setConfirmPushAll] = useState(false);
  const [webhookOrigin, setWebhookOrigin] = useState('');

  const [gsSavedConfig, setGsSavedConfig] = useState<GoogleSheetConfig | null>(
    initialGoogleSheet ?? null
  );
  const [gsLoading, setGsLoading] = useState(false);
  const [gsSyncingNow, setGsSyncingNow] = useState(false);
  const [gsPushing, setGsPushing] = useState(false);
  const [gsTesting, setGsTesting] = useState(false);
  const [gsSaving, setGsSaving] = useState(false);
  const [gsError, setGsError] = useState<string | null>(null);
  const [gsSuccess, setGsSuccess] = useState<string | null>(null);
  const gsEditedRef = useRef(false);

  useEffect(() => {
    setWebhookOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    setGsSavedConfig(initialGoogleSheet ?? null);
    if (!gsEditedRef.current) {
      setGsUrl(initialGoogleSheet?.url ?? '');
      setGsSheetName(initialGoogleSheet?.namaSheet ?? '');
      setAppsScriptUrl(initialGoogleSheet?.appsScriptUrl ?? '');
      setBridgeToken(initialGoogleSheet?.bridgeToken ?? '');
      setAutoPushKelola(initialGoogleSheet?.autoPushKelola !== false);
      setAutoSyncEnabled(Boolean(initialGoogleSheet?.autoSyncEnabled));
      setAutoSyncIntervalMinutes(initialGoogleSheet?.autoSyncIntervalMinutes ?? 15);
      if (initialGoogleSheet?.mode === 'ONE_WAY_URL' && !initialGoogleSheet.appsScriptUrl) {
        setGsMode('ONE_WAY_URL');
      } else if (initialGoogleSheet?.mode === 'TWO_WAY_APPS_SCRIPT') {
        setGsMode('TWO_WAY_APPS_SCRIPT');
      }
    }
  }, [initialGoogleSheet]);

  const appsScriptCode = useMemo(
    () =>
      generateAppsScriptBridgeCode({
        token: bridgeToken.trim() || 'GANTI_TOKEN_RAHASIA_MIN_16_KARAKTER',
        defaultSheetName: gsSheetName.trim() || 'OPNAME',
        webhookUrl: webhookOrigin ? `${webhookOrigin}/api/webhooks/sheets` : '',
      }),
    [bridgeToken, gsSheetName, webhookOrigin]
  );

  const bridgeBusy = gsLoading || gsSyncingNow || gsPushing || gsTesting || gsSaving;

  const jalankanAnalisisMatrix = (
    matrix: unknown[][],
    namaFile: string,
    customSuccessToast?: string
  ) => {
    const res = analisisMatrixSheet(matrix, namaFile, daftarBerkasLama, aturanCtx);
    if (!res.ok) {
      setPratinjauImport(null);
      setPenolakan({
        namaFile: res.namaFile,
        alasan: res.alasan,
        headerDitemukan: res.headerDitemukan,
      });
      onToast('File ditolak karena tidak memenuhi syarat kolom wajib.');
      return;
    }
    setPenolakan(null);
    setPratinjauImport(res.pratinjau);
    onToast(
      customSuccessToast ||
        'Pemeriksaan file selesai. Silakan periksa laporan sebelum menyimpan.'
    );
  };

  const prosesSheetDariWorkbook = (
    wb: XLSX.WorkBook,
    sheetName: string,
    namaFile: string,
    customSuccessToast?: string
  ) => {
    const matrix = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
      header: 1,
      raw: true,
      defval: '',
    }) as unknown[][];
    jalankanAnalisisMatrix(matrix, namaFile, customSuccessToast);
  };

  const prosesArrayBufferWorkbook = (
    buf: ArrayBuffer,
    namaFile: string,
    preferredSheetName?: string
  ) => {
    setNamaFileMenunggu(namaFile);
    setPenolakan(null);
    setPratinjauImport(null);
    setSheetNames([]);
    setWorkbookAktif(null);
    setRemoteBridgePullActive(false);

    try {
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false });
      const sheets = wb.SheetNames || [];
      if (sheets.length === 0) {
        setPenolakan({
          namaFile,
          alasan: 'Workbook Excel kosong.',
          headerDitemukan: [],
        });
        onToast('File ditolak karena tidak memenuhi syarat kolom wajib.');
        return;
      }

      const preferredTrim = String(preferredSheetName || '').trim();
      let targetSheet: string | undefined;
      let fallbackNotice: string | undefined;

      if (preferredTrim) {
        targetSheet = sheets.find(
          (s) => s.trim().toLowerCase() === preferredTrim.toLowerCase()
        );
      }

      if (!targetSheet) {
        targetSheet = sheets.find((s) => s.trim().toUpperCase() === 'OPNAME');
        if (!targetSheet) {
          targetSheet =
            sheets.find((s) => {
              const rows = XLSX.utils.sheet_to_json(wb.Sheets[s], {
                header: 1,
                raw: true,
                defval: '',
              }) as unknown[][];
              const hdr = (rows[0] || []).map((h) => normalisasiNamaTeks(h));
              return (
                (hdr.includes('BERKAS') || hdr.includes('NO BERKAS')) && hdr.includes('POSISI')
              );
            }) || sheets[0];
        }
        if (preferredTrim) {
          fallbackNotice = `Sheet "${preferredTrim}" tidak ditemukan; sistem membuka sheet "${targetSheet}". Periksa pratinjau sebelum menyimpan.`;
        }
      }

      setWorkbookAktif(wb);
      setSheetNames(sheets);
      setSelectedSheet(targetSheet);
      prosesSheetDariWorkbook(wb, targetSheet, namaFile, fallbackNotice);
    } catch (err) {
      setPenolakan({
        namaFile,
        alasan: `Gagal mem-parsing file Excel: ${
          err instanceof Error ? err.message : String(err)
        }`,
        headerDitemukan: [],
      });
      onToast('File ditolak karena tidak memenuhi syarat kolom wajib.');
    }
  };

  const bacaFileUpload = (file: File) => {
    const namaFile = file.name;
    const ext = (namaFile.split('.').pop() || '').toLowerCase();
    setNamaFileMenunggu(namaFile);
    setPenolakan(null);
    setPratinjauImport(null);
    setSheetNames([]);
    setWorkbookAktif(null);

    if (!['csv', 'xlsx', 'xls'].includes(ext)) {
      setPenolakan({
        namaFile,
        alasan: 'Format file tidak didukung. Gunakan file CSV, XLSX, atau XLS.',
        headerDitemukan: [],
      });
      onToast('File ditolak karena tidak memenuhi syarat kolom wajib.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => onToast('Gagal membaca file dari komputer.');

    if (ext === 'csv') {
      reader.onload = (e) => {
        const text = String(e.target?.result || '');
        jalankanAnalisisMatrix(parseCsvTeks(text), namaFile);
      };
      reader.readAsText(file, 'utf-8');
      return;
    }

    reader.onload = (e) => {
      const buf = e.target?.result as ArrayBuffer;
      prosesArrayBufferWorkbook(buf, namaFile);
    };
    reader.readAsArrayBuffer(file);
  };

  const handleTarikGoogleSheets = async () => {
    setGsError(null);
    setGsSuccess(null);
    const parsed = parseGoogleSheetsUrl(gsUrl);
    if (!parsed.ok) {
      setGsError(parsed.message);
      return;
    }

    setPenolakan(null);
    setPratinjauImport(null);
    setSheetNames([]);
    setWorkbookAktif(null);
    setRemoteBridgePullActive(false);
    setGsLoading(true);

    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: gsUrl.trim(),
          namaSheet: gsSheetName.trim(),
          simpanLink: gsSimpanLink,
          autoSyncEnabled,
          autoSyncIntervalMinutes,
        }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        const msg =
          data.message || `Gagal menarik data dari Google Spreadsheets (HTTP ${res.status}).`;
        setGsError(msg);
        onToast(msg);
        return;
      }

      const displayFileName =
        decodeHeaderSafe(res.headers.get('x-sheet-file-name')) || 'Google Sheets.xlsx';
      const preferred =
        decodeHeaderSafe(res.headers.get('x-sheet-preferred-name')) || gsSheetName.trim();
      const syncedAt = decodeHeaderSafe(res.headers.get('x-sheet-synced-at'));
      const cleanedUrl =
        decodeHeaderSafe(res.headers.get('x-sheet-cleaned-url')) || parsed.data.cleanedUrl;

      const buf = await res.arrayBuffer();
      setGsUrl(cleanedUrl);
      gsEditedRef.current = false;

      if (gsSimpanLink) {
        const nextCfg: GoogleSheetConfig = {
          ...(gsSavedConfig || {}),
          url: cleanedUrl,
          namaSheet: preferred,
          mode: 'ONE_WAY_URL',
          autoSyncEnabled,
          autoSyncIntervalMinutes,
          ...(syncedAt ? { terakhirTarik: syncedAt } : {}),
        };
        setGsSavedConfig(nextCfg);
        onGoogleSheetSaved?.(nextCfg);
      }

      prosesArrayBufferWorkbook(buf, displayFileName, preferred || undefined);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal terhubung saat menarik file dari Google Spreadsheets.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsLoading(false);
    }
  };

  const handleSimpanLinkSheets = async () => {
    setGsError(null);
    const parsed = parseGoogleSheetsUrl(gsUrl);
    if (!parsed.ok) {
      setGsError(parsed.message);
      return;
    }

    setGsSaving(true);
    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ONE_WAY_URL',
          url: gsUrl.trim(),
          namaSheet: gsSheetName.trim(),
          autoSyncEnabled,
          autoSyncIntervalMinutes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        googleSheet?: GoogleSheetConfig | null;
        shellMeta?: ShellMeta;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Gagal menyimpan link Google Spreadsheets.';
        setGsError(msg);
        onToast(msg);
        return;
      }
      const saved = data.googleSheet ?? null;
      setGsSavedConfig(saved);
      if (saved?.url) setGsUrl(saved.url);
      gsEditedRef.current = false;
      onGoogleSheetSaved?.(saved);
      if (data.shellMeta) onSyncApplied?.(data.shellMeta);
      onToast(
        saved?.autoSyncEnabled
          ? `Link & auto-sync (setiap ${saved.autoSyncIntervalMinutes ?? 15} menit) disimpan.`
          : 'Link Google Spreadsheets berhasil disimpan.'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyimpan link Google Spreadsheets.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsSaving(false);
    }
  };

  const handleHapusLinkSheets = async () => {
    setGsError(null);
    setGsSaving(true);
    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: '', namaSheet: '' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        shellMeta?: ShellMeta;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Gagal menghapus link Google Spreadsheets.';
        setGsError(msg);
        onToast(msg);
        return;
      }
      setGsUrl('');
      setGsSheetName('');
      setAutoSyncEnabled(false);
      setAutoSyncIntervalMinutes(15);
      setGsSavedConfig(null);
      setGsError(null);
      setGsSuccess(null);
      gsEditedRef.current = false;
      onGoogleSheetSaved?.(null);
      if (data.shellMeta) onSyncApplied?.(data.shellMeta);
      onToast('Koneksi link Google Spreadsheets dihapus.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menghapus link Google Spreadsheets.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsSaving(false);
    }
  };

  const validateTwoWayInputs = (): { url: string; token: string } | null => {
    const parsed = parseAppsScriptWebAppUrl(appsScriptUrl);
    if (!parsed.ok) {
      setGsError(parsed.message);
      return null;
    }
    const token = bridgeToken.trim();
    if (token.length < 8) {
      setGsError(
        'Token rahasia bridge minimal 8 karakter wajib diisi (klik "Buat Token" jika belum ada).'
      );
      return null;
    }
    return { url: parsed.data.cleanedUrl, token };
  };

  const handleTestBridge = async () => {
    setGsError(null);
    setGsSuccess(null);
    const creds = validateTwoWayInputs();
    if (!creds) return;

    setGsTesting(true);
    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ping',
          mode: 'TWO_WAY_APPS_SCRIPT',
          appsScriptUrl: creds.url,
          bridgeToken: creds.token,
          namaSheet: gsSheetName.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        spreadsheetName?: string;
        sheetName?: string;
        totalRows?: number;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Uji koneksi ke Google Apps Script gagal.';
        setGsError(msg);
        onToast(msg);
        return;
      }
      const msg = `Terhubung ke "${data.spreadsheetName || 'Google Sheets'}" (Sheet "${
        data.sheetName || 'OPNAME'
      }", ${Number(data.totalRows || 0).toLocaleString('id-ID')} baris).`;
      setGsSuccess(msg);
      onToast(msg);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menguji koneksi Google Apps Script.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsTesting(false);
    }
  };

  const handleSaveBridgeConfig = async () => {
    setGsError(null);
    setGsSuccess(null);
    const creds = validateTwoWayInputs();
    if (!creds) return;

    setGsSaving(true);
    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'TWO_WAY_APPS_SCRIPT',
          appsScriptUrl: creds.url,
          bridgeToken: creds.token,
          namaSheet: gsSheetName.trim(),
          autoPushKelola,
          autoSyncEnabled,
          autoSyncIntervalMinutes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        googleSheet?: GoogleSheetConfig | null;
        shellMeta?: ShellMeta;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Gagal menyimpan pengaturan koneksi 2 arah.';
        setGsError(msg);
        onToast(msg);
        return;
      }
      const saved = data.googleSheet ?? null;
      setGsSavedConfig(saved);
      if (saved?.appsScriptUrl) setAppsScriptUrl(saved.appsScriptUrl);
      if (saved?.bridgeToken) setBridgeToken(saved.bridgeToken);
      gsEditedRef.current = false;
      onGoogleSheetSaved?.(saved);
      if (data.shellMeta) onSyncApplied?.(data.shellMeta);
      setGsSuccess('Pengaturan koneksi 2 arah Google Spreadsheets berhasil disimpan.');
      onToast('Pengaturan koneksi 2 arah berhasil disimpan.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan koneksi 2 arah.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsSaving(false);
    }
  };

  const handlePullBridge = async (overrideSheet?: string) => {
    setGsError(null);
    setGsSuccess(null);
    const creds = validateTwoWayInputs();
    if (!creds) return;

    const targetSheet =
      typeof overrideSheet === 'string' ? overrideSheet.trim() : gsSheetName.trim();

    setPenolakan(null);
    setPratinjauImport(null);
    setWorkbookAktif(null);
    setGsLoading(true);

    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'pull',
          mode: 'TWO_WAY_APPS_SCRIPT',
          appsScriptUrl: creds.url,
          bridgeToken: creds.token,
          namaSheet: targetSheet,
          autoPushKelola,
          autoSyncEnabled,
          autoSyncIntervalMinutes,
          simpanLink: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        spreadsheetName?: string;
        sheetName?: string;
        sheetNames?: string[];
        matrix?: unknown[][];
        googleSheet?: GoogleSheetConfig | null;
      };
      if (!res.ok || !data.ok || !Array.isArray(data.matrix)) {
        const msg = data.message || 'Gagal menarik data dari Google Apps Script.';
        setGsError(msg);
        onToast(msg);
        return;
      }

      const activeSheet = data.sheetName || targetSheet || 'OPNAME';
      const fileLabel = `Google Sheets — ${
        data.spreadsheetName || 'Spreadsheet'
      } (${activeSheet})`;

      setNamaFileMenunggu(fileLabel);
      setSheetNames(Array.isArray(data.sheetNames) ? data.sheetNames : []);
      setSelectedSheet(activeSheet);
      setRemoteBridgePullActive(true);
      setAppsScriptUrl(creds.url);
      gsEditedRef.current = false;

      if (data.googleSheet) {
        setGsSavedConfig(data.googleSheet);
        onGoogleSheetSaved?.(data.googleSheet);
      }

      jalankanAnalisisMatrix(data.matrix, fileLabel);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menarik data dari Google Apps Script.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsLoading(false);
    }
  };

  const handlePushAllBridge = async () => {
    setGsError(null);
    setGsSuccess(null);
    setConfirmPushAll(false);
    const creds = validateTwoWayInputs();
    if (!creds) return;

    setGsPushing(true);
    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_all',
          mode: 'TWO_WAY_APPS_SCRIPT',
          appsScriptUrl: creds.url,
          bridgeToken: creds.token,
          namaSheet: gsSheetName.trim(),
          autoPushKelola,
          autoSyncEnabled,
          autoSyncIntervalMinutes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        totalSent?: number;
        updated?: number;
        inserted?: number;
        skippedFormulas?: number;
        googleSheet?: GoogleSheetConfig | null;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Gagal mengirim data ke Google Spreadsheets.';
        setGsError(msg);
        onToast(msg);
        return;
      }
      if (data.googleSheet) {
        setGsSavedConfig(data.googleSheet);
        onGoogleSheetSaved?.(data.googleSheet);
      }
      gsEditedRef.current = false;
      const formulaInfo =
        Number(data.skippedFormulas || 0) > 0
          ? `, ${data.skippedFormulas} sel rumus dipertahankan`
          : '';
      const msg = `Sinkronisasi SIMON → Sheets selesai (${Number(
        data.updated || 0
      ).toLocaleString('id-ID')} diperbarui, ${Number(data.inserted || 0).toLocaleString(
        'id-ID'
      )} ditambah${formulaInfo}).`;
      setGsSuccess(msg);
      onToast(msg);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mengirim data ke Google Spreadsheets.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsPushing(false);
    }
  };

  const handleClearBridgeConfig = async () => {
    setGsError(null);
    setGsSuccess(null);
    setConfirmPushAll(false);
    setGsSaving(true);
    try {
      const res = await fetch('/api/admin/unggah/sheets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clear: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        shellMeta?: ShellMeta;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Gagal memutuskan koneksi Google Spreadsheets.';
        setGsError(msg);
        onToast(msg);
        return;
      }
      setGsUrl('');
      setGsSheetName('');
      setAppsScriptUrl('');
      setBridgeToken('');
      setAutoPushKelola(true);
      setAutoSyncEnabled(false);
      setAutoSyncIntervalMinutes(15);
      setGsSavedConfig(null);
      setRemoteBridgePullActive(false);
      gsEditedRef.current = false;
      onGoogleSheetSaved?.(null);
      if (data.shellMeta) onSyncApplied?.(data.shellMeta);
      onToast('Koneksi Google Spreadsheets diputuskan.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memutuskan koneksi Google Spreadsheets.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsSaving(false);
    }
  };

  const handleSyncSheetsNow = async () => {
    setGsError(null);
    setGsSuccess(null);

    if (gsMode === 'TWO_WAY_APPS_SCRIPT') {
      const creds = validateTwoWayInputs();
      if (!creds) return;
    } else {
      const parsed = parseGoogleSheetsUrl(gsUrl);
      if (!parsed.ok) {
        setGsError(parsed.message);
        return;
      }
    }

    setGsSyncingNow(true);
    try {
      if (gsEditedRef.current || !gsSavedConfig) {
        const saveRes = await fetch('/api/admin/unggah/sheets', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            gsMode === 'TWO_WAY_APPS_SCRIPT'
              ? {
                  mode: 'TWO_WAY_APPS_SCRIPT',
                  appsScriptUrl: appsScriptUrl.trim(),
                  bridgeToken: bridgeToken.trim(),
                  namaSheet: gsSheetName.trim(),
                  autoPushKelola,
                  autoSyncEnabled,
                  autoSyncIntervalMinutes,
                }
              : {
                  mode: 'ONE_WAY_URL',
                  url: gsUrl.trim(),
                  namaSheet: gsSheetName.trim(),
                  autoSyncEnabled,
                  autoSyncIntervalMinutes,
                }
          ),
        });
        const saveData = (await saveRes.json().catch(() => ({}))) as {
          ok?: boolean;
          message?: string;
          googleSheet?: GoogleSheetConfig | null;
        };
        if (!saveRes.ok || !saveData.ok) {
          const msg = saveData.message || 'Gagal menyimpan konfigurasi sebelum sinkronisasi.';
          setGsError(msg);
          onToast(msg);
          return;
        }
        if (saveData.googleSheet) {
          setGsSavedConfig(saveData.googleSheet);
          onGoogleSheetSaved?.(saveData.googleSheet);
        }
        gsEditedRef.current = false;
      }

      const res = await fetch('/api/admin/unggah/sheets/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        changed?: boolean;
        message?: string;
        shellMeta?: ShellMeta;
      };
      if (!res.ok || !data.ok) {
        const msg = data.message || 'Gagal menyinkronkan data dari Google Spreadsheets.';
        setGsError(msg);
        onToast(msg);
        return;
      }

      const msg =
        data.message ||
        (data.changed
          ? 'Data berhasil ditarik & diterapkan dari Google Sheets.'
          : 'Data sudah mutakhir.');
      const syncMeta = data.shellMeta?.googleSheetAutoSync;
      if (syncMeta) {
        const nextSaved: GoogleSheetConfig = {
          ...(gsSavedConfig || { url: gsUrl.trim(), namaSheet: gsSheetName.trim(), mode: gsMode }),
          autoSyncEnabled: syncMeta.enabled,
          autoSyncIntervalMinutes: syncMeta.intervalMinutes,
          ...(syncMeta.terakhirTarik ? { terakhirTarik: syncMeta.terakhirTarik } : {}),
          ...(syncMeta.lastAutoSyncAtISO ? { lastAutoSyncAtISO: syncMeta.lastAutoSyncAtISO } : {}),
          ...(syncMeta.statusSinkronTerakhir
            ? { statusSinkronTerakhir: syncMeta.statusSinkronTerakhir }
            : {}),
        };
        setGsSavedConfig(nextSaved);
        onGoogleSheetSaved?.(nextSaved);
      }
      setGsSuccess(msg);
      const lap = data.shellMeta?.laporanSyncTerakhir;
      const totalMasalah = lap
        ? lap.daftarDuplikat.length +
          lap.daftarAnomaliJanggal.length +
          lap.namaBaruList.length +
          lap.barisErrorDilewati
        : 0;
      if (totalMasalah === 0 || !data.shellMeta) {
        onToast(msg);
      }
      onSyncApplied?.(data.shellMeta, {
        fromManual: true,
        changed: Boolean(data.changed),
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyinkronkan Google Spreadsheets.';
      setGsError(msg);
      onToast(msg);
    } finally {
      setGsSyncingNow(false);
    }
  };

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      onToast('Kode Google Apps Script disalin ke clipboard.');
    } catch {
      onToast('Gagal menyalin otomatis. Silakan salin manual dari kotak kode.');
    }
  };

  const batalPratinjauUnggah = () => {
    setPratinjauImport(null);
    setWorkbookAktif(null);
    setSheetNames([]);
    setPenolakan(null);
    setRemoteBridgePullActive(false);
  };

  const adalahAdmin = peran === 'ADMIN';

  return (
    <div id="view-unggah" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3">
        <button
          type="button"
          onClick={onKembaliPantau}
          className="text-[13px] font-semibold text-brand-blue hover:underline flex items-center gap-1.5 w-fit"
        >
          <span>← Kembali ke Pantau Berkas</span>
        </button>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Impor File Excel / Koneksi Langsung Google Spreadsheets
        </span>
      </div>

      {!adalahAdmin ? (
        <div
          id="unggah-non-admin-banner"
          className="bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 rounded-[20px] p-5 sm:p-6"
        >
          <h3 className="text-[16px] font-bold text-amber-950 dark:text-amber-200">Akses Khusus Admin</h3>
          <p className="text-[13px] text-amber-800 dark:text-amber-300 mt-1">
            Hanya <strong>Admin</strong> yang berwenang mengimpor file rekap Excel.
          </p>
        </div>
      ) : (
        <div id="unggah-spp-workspace" className="space-y-6">
          <div className="bg-white dark:bg-[#10172A] rounded-[20px] p-4 sm:p-7 shadow-card space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-bold text-slate-900 dark:text-slate-100">
                  Impor &amp; Sinkronisasi Rekap OPNAME (Excel, CSV, atau Google Sheets)
                </h2>
                <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
                  Data awal dari <code>Opname Berkas SP 2026.xlsx</code> (2.453 berkas) sudah
                  dimuat otomatis. Anda dapat mengunggah file lokal atau menarik langsung dari
                  Google Spreadsheets, lalu pilih mode <strong>Ganti Penuh</strong> (seluruh daftar
                  PU, PG, petugas &amp; permohonan 100% mengikuti file baru) atau{' '}
                  <strong>Gabung</strong> (mempertahankan berkas lama).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  batalPratinjauUnggah();
                  onResetOpnameBawaan();
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0 transition-smooth"
              >
                Reset ke Data OPNAME Bawaan
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
              <div
                id="drop-zone-upload"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const file = e.dataTransfer?.files?.[0];
                  if (file) bacaFileUpload(file);
                }}
                className={`border-2 border-dashed rounded-2xl p-6 sm:p-7 text-center flex flex-col items-center justify-center space-y-3 transition-smooth ${
                  dragOver
                    ? 'border-brand-blue bg-blue-50/40 dark:bg-blue-500/12'
                    : 'border-slate-200 dark:border-slate-700/70 hover:border-brand-blue/60 bg-[#F7F9FC] dark:bg-[#162038]'
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-brand-blue flex items-center justify-center mx-auto">
                  <svg
                    className="w-6 h-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M16 8l-4-4m0 0L8 8m4-4v12"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-[14px] font-bold text-slate-900 dark:text-slate-100">
                    Pilih atau seret file Excel / CSV OPNAME SPP ke sini
                  </p>
                  <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    Kolom wajib dicocokkan lewat nama header: <strong>BERKAS</strong> (atau{' '}
                    <strong>NO BERKAS</strong> &amp; <strong>TAHUN</strong>),{' '}
                    <strong>NAMA PEMOHON</strong>, <strong>JENIS PERMOHONAN</strong>,{' '}
                    <strong>Posisi</strong>, <strong>TANGGAL POSISI</strong> (kolom tersembunyi{' '}
                    <code>302</code> &amp; <code>305</code> diabaikan otomatis).
                  </p>
                </div>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <label className="cursor-pointer px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-semibold shadow-blue-glow transition-smooth">
                    <span>Pilih File (.xlsx / .xls / .csv)</span>
                    <input
                      id="input-file-rekap"
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) bacaFileUpload(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div
                id="panel-google-sheets"
                className="rounded-2xl p-4 sm:p-6 bg-[#F7F9FC] dark:bg-[#162038] border border-emerald-200/80 dark:border-emerald-400/30 flex flex-col justify-between space-y-4 min-w-0"
              >
                <div className="space-y-3.5 min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <svg
                          className="w-5 h-5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M3 10h18M3 14h18M9 4v16M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z"
                          />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          Koneksi Langsung Google Spreadsheets
                        </h3>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {gsMode === 'TWO_WAY_APPS_SCRIPT'
                            ? 'Sinkronisasi 2 arah lewat Apps Script Web App'
                            : 'Tarik langsung lewat link Viewer (.xlsx)'}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold shrink-0 whitespace-nowrap">
                      {gsMode === 'TWO_WAY_APPS_SCRIPT'
                        ? '2 Arah • Sheets ↔ SIMON'
                        : '1 Arah • Sheets → SIMON'}
                    </span>
                  </div>

                  {/* Switcher Mode 2 Arah vs 1 Arah */}
                  <div className="grid grid-cols-2 rounded-xl bg-white dark:bg-[#10172A] p-1 border border-slate-200/80 dark:border-slate-700/60 gap-1">
                    <button
                      id="tab-gs-twoway"
                      type="button"
                      onClick={() => {
                        setGsMode('TWO_WAY_APPS_SCRIPT');
                        setGsError(null);
                        setGsSuccess(null);
                      }}
                      className={
                        gsMode === 'TWO_WAY_APPS_SCRIPT'
                          ? 'px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold bg-emerald-600 text-white shadow-2xs transition-smooth text-center'
                          : 'px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth text-center'
                      }
                    >
                      2 Arah (Apps Script)
                    </button>
                    <button
                      id="tab-gs-oneway"
                      type="button"
                      onClick={() => {
                        setGsMode('ONE_WAY_URL');
                        setGsError(null);
                        setGsSuccess(null);
                        setConfirmPushAll(false);
                      }}
                      className={
                        gsMode === 'ONE_WAY_URL'
                          ? 'px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold bg-slate-800 text-white shadow-2xs transition-smooth text-center'
                          : 'px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-smooth text-center'
                      }
                    >
                      1 Arah (Link Viewer)
                    </button>
                  </div>

                  {gsMode === 'TWO_WAY_APPS_SCRIPT' ? (
                    <>
                      {gsSavedConfig?.appsScriptUrl && (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 space-y-1 text-[11.5px]">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Bridge 2 Arah Tersambung
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#10172A]/80 border border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-300 font-semibold text-[10.5px]">
                              {gsSavedConfig.autoPushKelola !== false
                                ? 'Auto-Sync Kelola Aktif'
                                : 'Sinkron Manual'}
                            </span>
                          </div>
                          {(gsSavedConfig.terakhirTarik || gsSavedConfig.terakhirKirim) && (
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-emerald-700/90 dark:text-emerald-300/90">
                              {gsSavedConfig.terakhirTarik && (
                                <span>{`Tarik: ${gsSavedConfig.terakhirTarik}`}</span>
                              )}
                              {gsSavedConfig.terakhirKirim && (
                                <span>{`Kirim: ${gsSavedConfig.terakhirKirim}`}</span>
                              )}
                            </div>
                          )}
                          {gsSavedConfig.statusSinkronTerakhir && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              {gsSavedConfig.statusSinkronTerakhir}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="space-y-2.5">
                        <div>
                          <label
                            htmlFor="input-apps-script-url"
                            className="block text-[11.5px] font-bold text-slate-700 dark:text-slate-200 mb-1"
                          >
                            URL Web App Google Apps Script
                          </label>
                          <input
                            id="input-apps-script-url"
                            type="url"
                            value={appsScriptUrl}
                            onChange={(e) => {
                              gsEditedRef.current = true;
                              setAppsScriptUrl(e.target.value);
                              if (gsError) setGsError(null);
                            }}
                            placeholder="https://script.google.com/macros/s/.../exec"
                            disabled={bridgeBusy}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="input-bridge-token"
                            className="block text-[11.5px] font-bold text-slate-700 dark:text-slate-200 mb-1"
                          >
                            Token Rahasia Bridge
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="input-bridge-token"
                              type="text"
                              value={bridgeToken}
                              onChange={(e) => {
                                gsEditedRef.current = true;
                                setBridgeToken(e.target.value);
                                if (gsError) setGsError(null);
                              }}
                              placeholder="Minimal 8 karakter (contoh: simon_...)"
                              disabled={bridgeBusy}
                              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs font-mono text-slate-800 dark:text-slate-100 placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                            />
                            <button
                              id="btn-generate-bridge-token"
                              type="button"
                              onClick={() => {
                                gsEditedRef.current = true;
                                setBridgeToken(generateRandomBridgeToken());
                                if (gsError) setGsError(null);
                              }}
                              disabled={bridgeBusy}
                              className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 transition-smooth"
                            >
                              Buat Token
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="input-gsheets-sheet-twoway"
                            className="block text-[11.5px] font-bold text-slate-700 dark:text-slate-200 mb-1"
                          >
                            Nama Sheet Target (Opsional)
                          </label>
                          <input
                            id="input-gsheets-sheet-twoway"
                            type="text"
                            value={gsSheetName}
                            onChange={(e) => {
                              gsEditedRef.current = true;
                              setGsSheetName(e.target.value);
                            }}
                            placeholder="OPNAME (kosongkan untuk deteksi otomatis)"
                            disabled={bridgeBusy}
                            className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                          />
                        </div>

                        <label className="flex items-start gap-2 text-[11.5px] text-slate-600 dark:text-slate-300 cursor-pointer select-none pt-0.5">
                          <input
                            id="chk-auto-push-kelola"
                            type="checkbox"
                            checked={autoPushKelola}
                            onChange={(e) => {
                              gsEditedRef.current = true;
                              setAutoPushKelola(e.target.checked);
                            }}
                            disabled={bridgeBusy}
                            className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                          />
                          <span>
                            Kirim otomatis ke Google Sheets setiap tambah, edit cepat, atau hapus di{' '}
                            <strong>Kelola Berkas</strong>
                          </span>
                        </label>
                      </div>
                    </>
                  ) : (
                    <>
                      {gsSavedConfig?.url && (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 flex flex-wrap items-center justify-between gap-1.5 text-[11.5px]">
                          <span className="font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Link tersimpan
                          </span>
                          {gsSavedConfig.terakhirTarik && (
                            <span className="text-emerald-700/90 dark:text-emerald-300/90 font-medium">
                              {`Terakhir ditarik: ${gsSavedConfig.terakhirTarik}`}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="space-y-2.5">
                        <div>
                          <label
                            htmlFor="input-gsheets-url"
                            className="block text-[11.5px] font-bold text-slate-700 dark:text-slate-200 mb-1"
                          >
                            Link Google Spreadsheets
                          </label>
                          <input
                            id="input-gsheets-url"
                            type="url"
                            value={gsUrl}
                            onChange={(e) => {
                              gsEditedRef.current = true;
                              setGsUrl(e.target.value);
                              if (gsError) setGsError(null);
                            }}
                            placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                            disabled={bridgeBusy}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="input-gsheets-sheet"
                            className="block text-[11.5px] font-bold text-slate-700 dark:text-slate-200 mb-1"
                          >
                            Nama Sheet (Opsional)
                          </label>
                          <input
                            id="input-gsheets-sheet"
                            type="text"
                            value={gsSheetName}
                            onChange={(e) => {
                              gsEditedRef.current = true;
                              setGsSheetName(e.target.value);
                            }}
                            placeholder="OPNAME (kosongkan untuk deteksi otomatis)"
                            disabled={bridgeBusy}
                            className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                          />
                        </div>

                        <label className="flex items-center gap-2 text-[11.5px] text-slate-600 dark:text-slate-300 cursor-pointer select-none pt-0.5">
                          <input
                            id="chk-simpan-gsheets"
                            type="checkbox"
                            checked={gsSimpanLink}
                            onChange={(e) => setGsSimpanLink(e.target.checked)}
                            disabled={bridgeBusy}
                            className="rounded border-slate-300 dark:border-slate-600 text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                          />
                          <span>Simpan link ini agar sinkronisasi berikutnya cukup 1 klik</span>
                        </label>
                      </div>
                    </>
                  )}

                  {gsError && (
                    <div
                      id="gsheets-error-box"
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 text-[12px] text-rose-800 dark:text-rose-300 leading-relaxed"
                    >
                      {gsError}
                    </div>
                  )}

                  {gsSuccess && (
                    <div
                      id="gsheets-success-box"
                      className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 text-[12px] text-emerald-800 dark:text-emerald-300 leading-relaxed font-medium"
                    >
                      {gsSuccess}
                    </div>
                  )}

                  <div
                    id="gsheets-autosync-box"
                    className="p-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                        <input
                          id="chk-autosync-gsheets"
                          type="checkbox"
                          checked={autoSyncEnabled}
                          onChange={(e) => {
                            gsEditedRef.current = true;
                            setAutoSyncEnabled(e.target.checked);
                          }}
                          disabled={bridgeBusy}
                          className="rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Tarik otomatis berkala dari Google Sheets</span>
                      </label>
                      {autoSyncEnabled && (
                        <select
                          id="select-autosync-interval"
                          value={autoSyncIntervalMinutes}
                          onChange={(e) => {
                            gsEditedRef.current = true;
                            setAutoSyncIntervalMinutes(Number(e.target.value) || 15);
                          }}
                          disabled={bridgeBusy}
                          aria-label="Interval Tarik Otomatis"
                          className="py-1 px-2 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
                        >
                          <option value={2}>Setiap 2 menit</option>
                          <option value={5}>Setiap 5 menit</option>
                          <option value={15}>Setiap 15 menit</option>
                          <option value={30}>Setiap 30 menit</option>
                          <option value={60}>Setiap 60 menit</option>
                        </select>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      Otomatis memeriksa Google Sheets sesuai interval yang dipilih (saat dashboard
                      Admin aktif atau via endpoint cron), lalu memunculkan notifikasi pop-up jika
                      ditemukan berkas ganda atau tahun/tanggal janggal.
                    </p>
                    {laporanSyncTerakhir &&
                      laporanSyncTerakhir.daftarDuplikat.length +
                        laporanSyncTerakhir.daftarAnomaliJanggal.length +
                        laporanSyncTerakhir.namaBaruList.length +
                        laporanSyncTerakhir.barisErrorDilewati >
                        0 && (
                        <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-amber-700 dark:text-amber-300 font-semibold">
                            {`${laporanSyncTerakhir.daftarDuplikat.length} berkas ganda • ${laporanSyncTerakhir.daftarAnomaliJanggal.length} tahun/tgl janggal`}
                          </span>
                          {onBukaTinjauSync && (
                            <button
                              type="button"
                              onClick={onBukaTinjauSync}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200 font-bold transition-smooth"
                            >
                              Tinjau Masalah Saja
                            </button>
                          )}
                        </div>
                      )}
                  </div>
                </div>

                {gsMode === 'TWO_WAY_APPS_SCRIPT' ? (
                  <div className="space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        id="btn-pull-bridge"
                        type="button"
                        onClick={() => handlePullBridge()}
                        disabled={bridgeBusy || !appsScriptUrl.trim() || !bridgeToken.trim()}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-55 text-white text-xs font-semibold transition-smooth inline-flex items-center gap-2 shadow-xs cursor-pointer disabled:cursor-not-allowed"
                      >
                        {gsLoading && (
                          <svg
                            className="w-3.5 h-3.5 animate-spin"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="3"
                            />
                            <path
                              className="opacity-75"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
                            />
                          </svg>
                        )}
                        <span>
                          {gsLoading ? 'Menarik...' : 'Tarik & Pratinjau dari Sheets'}
                        </span>
                      </button>

                      <button
                        id="btn-sync-now-bridge"
                        type="button"
                        onClick={handleSyncSheetsNow}
                        disabled={bridgeBusy || !appsScriptUrl.trim() || !bridgeToken.trim()}
                        className="px-3.5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-55 text-white text-xs font-semibold transition-smooth cursor-pointer disabled:cursor-not-allowed"
                      >
                        {gsSyncingNow ? 'Menyinkronkan...' : 'Sinkronkan Langsung'}
                      </button>

                      {!confirmPushAll ? (
                        <button
                          id="btn-push-all-bridge"
                          type="button"
                          onClick={() => setConfirmPushAll(true)}
                          disabled={bridgeBusy || !appsScriptUrl.trim() || !bridgeToken.trim()}
                          className="px-3.5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-55 text-white text-xs font-semibold transition-smooth cursor-pointer disabled:cursor-not-allowed"
                        >
                          {gsPushing ? 'Mengirim ke Sheets...' : 'Kirim Semua ke Sheets'}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            id="btn-confirm-push-all-bridge"
                            type="button"
                            onClick={handlePushAllBridge}
                            disabled={bridgeBusy}
                            className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-smooth"
                          >
                            Yakin Kirim Semua?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmPushAll(false)}
                            className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            Batal
                          </button>
                        </div>
                      )}

                      <button
                        id="btn-test-bridge"
                        type="button"
                        onClick={handleTestBridge}
                        disabled={bridgeBusy || !appsScriptUrl.trim() || !bridgeToken.trim()}
                        className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-55 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth cursor-pointer disabled:cursor-not-allowed"
                      >
                        {gsTesting ? 'Menguji...' : 'Uji Koneksi'}
                      </button>

                      <button
                        id="btn-save-bridge"
                        type="button"
                        onClick={handleSaveBridgeConfig}
                        disabled={bridgeBusy || !appsScriptUrl.trim() || !bridgeToken.trim()}
                        className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-55 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth cursor-pointer disabled:cursor-not-allowed"
                      >
                        {gsSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
                      </button>

                      {(gsSavedConfig?.appsScriptUrl || gsSavedConfig?.url) && (
                        <button
                          id="btn-clear-bridge"
                          type="button"
                          onClick={handleClearBridgeConfig}
                          disabled={bridgeBusy}
                          className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-rose-200 dark:border-rose-400/30 hover:bg-rose-50 dark:hover:bg-rose-500/20 disabled:opacity-55 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-smooth cursor-pointer disabled:cursor-not-allowed"
                        >
                          Putuskan
                        </button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-2.5 min-w-0">
                      <button
                        id="btn-toggle-apps-script-guide"
                        type="button"
                        onClick={() => setGuideOpen((v) => !v)}
                        className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-200 inline-flex items-center gap-1.5"
                      >
                        <span>
                          {guideOpen
                            ? '▾ Sembunyikan Panduan & Kode Apps Script'
                            : '▸ Panduan & Kode Apps Script (Siap Salin)'}
                        </span>
                      </button>

                      {guideOpen && (
                        <div
                          id="apps-script-guide-box"
                          className="p-3.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200/80 dark:border-slate-700/60 space-y-3 text-[11.5px] text-slate-600 dark:text-slate-300 min-w-0"
                        >
                          <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
                            <li>
                              Klik <strong>Buat Token</strong> di atas terlebih dahulu agar token
                              otomatis terisi ke dalam skrip di bawah.
                            </li>
                            <li>
                              Di Google Sheets buka menu <strong>Ekstensi → Apps Script</strong>,
                              hapus kode bawaan, lalu klik <strong>Salin Kode Apps Script</strong>{' '}
                              dan tempel.
                            </li>
                            <li>
                              Klik <strong>Simpan</strong>, lalu klik{' '}
                              <strong>Deploy → New deployment → Type: Web app</strong>, atur{' '}
                              <em>Execute as: Me</em> &amp; <em>Who has access: Anyone</em>.
                            </li>
                            <li>
                              Tempel URL Web app (berakhiran <code>/exec</code>) ke kolom di atas
                              lalu klik <strong>Uji Koneksi</strong> dan{' '}
                              <strong>Simpan Pengaturan</strong>.
                            </li>
                          </ol>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Opsional real-time <strong>Sheets → SIMON</strong>: di Apps Script
                            buka menu <strong>Triggers → Add Trigger</strong> untuk fungsi{' '}
                            <code>onSimonSheetEdit</code> (Event type: <em>On edit</em>) selama
                            URL server SIMON dapat diakses internet publik.
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              Pratinjau Code.gs
                            </span>
                            <button
                              id="btn-copy-apps-script"
                              type="button"
                              onClick={handleCopyAppsScript}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-smooth"
                            >
                              Salin Kode Apps Script
                            </button>
                          </div>
                          <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[10.5px] leading-relaxed max-h-56 overflow-auto max-w-full font-mono">
                            {appsScriptCode}
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        id="btn-tarik-gsheets"
                        type="button"
                        onClick={handleTarikGoogleSheets}
                        disabled={bridgeBusy || !gsUrl.trim()}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-55 text-white text-xs font-semibold transition-smooth inline-flex items-center gap-2 shadow-xs cursor-pointer disabled:cursor-not-allowed"
                      >
                        {gsLoading && (
                          <svg
                            className="w-3.5 h-3.5 animate-spin"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="3"
                            />
                            <path
                              className="opacity-75"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
                            />
                          </svg>
                        )}
                        <span>
                          {gsLoading
                            ? 'Menarik dari Google Sheets...'
                            : 'Tarik & Pratinjau dari Sheets'}
                        </span>
                      </button>

                      <button
                        id="btn-sync-now-gsheets"
                        type="button"
                        onClick={handleSyncSheetsNow}
                        disabled={bridgeBusy || !gsUrl.trim()}
                        className="px-3.5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-55 text-white text-xs font-semibold transition-smooth cursor-pointer disabled:cursor-not-allowed shadow-xs"
                      >
                        {gsSyncingNow ? 'Menyinkronkan...' : 'Sinkronkan Langsung'}
                      </button>

                      <button
                        id="btn-simpan-gsheets"
                        type="button"
                        onClick={handleSimpanLinkSheets}
                        disabled={bridgeBusy || !gsUrl.trim()}
                        className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-55 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth cursor-pointer disabled:cursor-not-allowed"
                      >
                        {gsSaving ? 'Menyimpan...' : 'Simpan Link'}
                      </button>

                      {gsSavedConfig?.url && (
                        <button
                          id="btn-hapus-gsheets"
                          type="button"
                          onClick={handleHapusLinkSheets}
                          disabled={bridgeBusy}
                          className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-rose-200 dark:border-rose-400/30 hover:bg-rose-50 dark:hover:bg-rose-500/20 disabled:opacity-55 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-smooth cursor-pointer disabled:cursor-not-allowed"
                        >
                          Putuskan Link
                        </button>
                      )}
                    </div>

                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                      Syarat akses: di Google Sheets klik <strong>Bagikan (Share)</strong> → ubah
                      Akses umum menjadi{' '}
                      <strong>&ldquo;Siapa saja yang memiliki link&rdquo;</strong> (Pengakses
                      lihat saja / Viewer), atau gunakan{' '}
                      <strong>File → Bagikan → Publikasikan ke web</strong>.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {sheetNames.length > 1 && (workbookAktif || remoteBridgePullActive) && (
              <div
                id="sheet-selector-box"
                className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Pilih Sheet dari Workbook Excel
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    Sistem otomatis memilih sheet <code>OPNAME</code> jika tersedia.
                  </p>
                </div>
                <select
                  id="select-excel-sheet"
                  value={selectedSheet}
                  onChange={(e) => {
                    const s = e.target.value;
                    setSelectedSheet(s);
                    if (!s) return;
                    if (workbookAktif) {
                      prosesSheetDariWorkbook(workbookAktif, s, namaFileMenunggu);
                    } else if (remoteBridgePullActive) {
                      setGsSheetName(s);
                      handlePullBridge(s);
                    }
                  }}
                  className="select-clean py-[11px] px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs leading-4 font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue cursor-pointer"
                >
                  {sheetNames.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {penolakan && (
            <div
              id="laporan-tolak-unggah"
              className="bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 rounded-[20px] p-6 space-y-2"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-bold text-rose-900 dark:text-rose-200">
                  File Ditolak — Kolom Wajib Tidak Lengkap
                </h3>
                <span id="tolak-nama-file" className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {penolakan.namaFile}
                </span>
              </div>
              <p id="tolak-alasan-teks" className="text-[13px] text-rose-800 dark:text-rose-300 leading-relaxed">
                {penolakan.alasan}
              </p>
              {penolakan.headerDitemukan.length > 0 && (
                <p id="tolak-header-ditemukan" className="text-[11.5px] text-rose-700/90 dark:text-rose-300/90">
                  {`Header terbaca: ${penolakan.headerDitemukan.join(', ')}`}
                </p>
              )}
            </div>
          )}

          {pratinjauImport && (
            <div id="laporan-pratinjau-unggah" className="space-y-5">
              <div className="bg-white dark:bg-[#10172A] rounded-[20px] p-7 shadow-card space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">
                      Laporan Pemeriksaan Nyata Sebelum Simpan
                    </span>
                    <h3 id="pratinjau-nama-file" className="text-[17px] font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {pratinjauImport.namaFile}
                    </h3>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold w-fit">
                    Seluruh Kolom Wajib Lengkap
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        BERKAS VALID SIAP MASUK
                      </span>
                      <span
                        id="prev-val-valid"
                        className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                      >
                        {`${pratinjauImport.jumlahValidBaru.toLocaleString('id-ID')} Berkas`}
                      </span>
                    </div>
                    <p id="prev-desc-valid" className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                      {`${pratinjauImport.jumlahValidBaru.toLocaleString('id-ID')} berkas unik valid siap diterapkan`}
                    </p>
                    <p id="prev-sub-valid" className="text-[12px] text-slate-500 dark:text-slate-400">
                      {pratinjauImport.berkasHilangCount > 0
                        ? `${pratinjauImport.berkasHilangCount.toLocaleString('id-ID')} berkas sebelumnya tidak ada di file ini (tetap disimpan dengan tanda).`
                        : 'Kecamatan dinormalisasi otomatis.'}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-brand-blue">
                        BERKAS GANDA (DEDUPLIKASI)
                      </span>
                      <span
                        id="prev-val-ganda"
                        className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                      >
                        {`${pratinjauImport.daftarDuplikat.length} Berkas`}
                      </span>
                    </div>
                    <p id="prev-desc-ganda" className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                      {pratinjauImport.daftarDuplikat.length > 0
                        ? `${pratinjauImport.daftarDuplikat.length} nomor berkas muncul lebih dari 1 kali`
                        : 'Tidak ditemukan berkas ganda'}
                    </p>
                    <p className="text-[12px] text-slate-500 dark:text-slate-400">
                      Diambil dari TANGGAL POSISI terbaru (jika sama, ambil baris paling bawah).
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-brand-purple">
                        NAMA PETUGAS BELUM DIKENAL
                      </span>
                      <span
                        id="prev-val-nama"
                        className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                      >
                        {`${pratinjauImport.namaBaruList.length} Nama`}
                      </span>
                    </div>
                    <p id="prev-desc-nama" className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                      {pratinjauImport.namaBaruList.length > 0
                        ? `${pratinjauImport.namaBaruList.length} nama petugas belum dikenal`
                        : 'Semua nama petugas sudah dikenali'}
                    </p>
                    <p id="prev-sub-nama" className="text-[12px] text-slate-500 dark:text-slate-400">
                      {pratinjauImport.namaBaruList.length > 0
                        ? `Contoh: ${pratinjauImport.namaBaruList
                            .slice(0, 4)
                            .map(([n]) => n)
                            .join(', ')}`
                        : 'Aturan nama petugas dapat dikelola di menu Atur Status & Nama.'}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        PERHATIAN &amp; BARIS DILEWATI
                      </span>
                      <span
                        id="prev-val-anomali"
                        className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                      >
                        {`${
                          pratinjauImport.barisKosongDilewati + pratinjauImport.barisErrorDilewati
                        } Dilewati • ${pratinjauImport.daftarAnomaliJanggal.length} Janggal`}
                      </span>
                    </div>
                    <p id="prev-desc-anomali" className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                      {`${pratinjauImport.barisKosongDilewati} baris kosong & ${pratinjauImport.barisErrorDilewati} baris error dilewati`}
                    </p>
                    <p id="prev-sub-anomali" className="text-[12px] text-slate-500 dark:text-slate-400">
                      {pratinjauImport.daftarAnomaliJanggal.length > 0
                        ? `${pratinjauImport.daftarAnomaliJanggal.length} berkas tahun/tanggal janggal tetap diimpor & ditandai.`
                        : 'Tidak ada tahun atau tanggal janggal.'}
                    </p>
                  </div>
                </div>

                <div id="pratinjau-detail-temuan" className="space-y-4">
                  {pratinjauImport.daftarDuplikat.length > 0 && (
                    <div className="border border-slate-200 dark:border-slate-700/70 rounded-2xl overflow-hidden">
                      <div className="px-4 py-3 bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200 dark:border-slate-700/70 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {`Daftar Berkas Duplikat (${pratinjauImport.daftarDuplikat.length})`}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Untuk diperiksa SPP</span>
                      </div>
                      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {pratinjauImport.daftarDuplikat.map((d) => (
                          <div
                            key={d.kunci}
                            className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                          >
                            <div>
                              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                {d.kunci}
                              </span>{' '}
                              <span className="text-slate-500 dark:text-slate-400 ml-1">{`(${d.jumlah}x)`}</span>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{d.detail}</p>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-brand-blue font-semibold shrink-0 w-fit">
                              {`Dipilih: Baris ${d.terpilihBaris}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {pratinjauImport.namaBaruList.length > 0 && (
                    <div className="border border-slate-200 dark:border-slate-700/70 rounded-2xl p-4 space-y-2">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {`Nama Baru Belum Dikenal (${pratinjauImport.namaBaruList.length})`}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {pratinjauImport.namaBaruList.map(([nama, cnt]) => (
                          <span
                            key={nama}
                            className="px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-400/30 text-purple-800 dark:text-purple-300 text-[11px] font-semibold"
                          >
                            {`${nama} (${cnt})`}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {pratinjauImport.daftarAnomaliJanggal.length > 0 && (
                    <div className="border border-amber-200 dark:border-amber-400/30 rounded-2xl overflow-hidden">
                      <div className="px-4 py-3 bg-amber-50/70 dark:bg-amber-500/15 border-b border-amber-200 dark:border-amber-400/30">
                        <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                          {`Tahun / Tanggal Janggal (${pratinjauImport.daftarAnomaliJanggal.length})`}
                        </span>
                      </div>
                      <div className="max-h-44 overflow-y-auto divide-y divide-amber-100 dark:divide-amber-500/20 text-xs">
                        {pratinjauImport.daftarAnomaliJanggal.slice(0, 50).map((a, idx) => (
                          <div
                            key={`${a.kunci}-${idx}`}
                            className="px-4 py-2 flex flex-wrap justify-between gap-2"
                          >
                            <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {`${a.kunci} (Baris ${a.baris})`}
                            </span>
                            <span className="text-amber-800 dark:text-amber-300">{a.alasan}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Pilihan Mode Impor: Ganti Penuh vs Gabung */}
                <div
                  id="pilihan-mode-impor"
                  className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/80 dark:border-slate-700/60 space-y-2.5"
                >
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Pilih Mode Penerapan Data &amp; Daftar Nama
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label
                      className={`p-3.5 rounded-xl border-2 cursor-pointer transition-smooth flex items-start gap-3 ${
                        modeImpor === 'GANTI_PENUH'
                          ? 'bg-blue-50/70 dark:bg-blue-500/15 border-brand-blue'
                          : 'bg-white dark:bg-[#10172A] border-slate-200 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <input
                        id="radio-mode-ganti-penuh"
                        type="radio"
                        name="mode-impor"
                        checked={modeImpor === 'GANTI_PENUH'}
                        onChange={() => setModeImpor('GANTI_PENUH')}
                        className="mt-0.5 text-brand-blue focus:ring-brand-blue"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {`Ganti Penuh (${pratinjauImport.jumlahValidBaru.toLocaleString('id-ID')} berkas)`}
                        </p>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          100% memakai data &amp; daftar nama (PU, PG, Petugas, Kecamatan,
                          Permohonan) dari file baru ini. Data lama tetap aman di Riwayat Versi.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`p-3.5 rounded-xl border-2 cursor-pointer transition-smooth flex items-start gap-3 ${
                        modeImpor === 'GABUNG'
                          ? 'bg-blue-50/70 dark:bg-blue-500/15 border-brand-blue'
                          : 'bg-white dark:bg-[#10172A] border-slate-200 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <input
                        id="radio-mode-gabung"
                        type="radio"
                        name="mode-impor"
                        checked={modeImpor === 'GABUNG'}
                        onChange={() => setModeImpor('GABUNG')}
                        className="mt-0.5 text-brand-blue focus:ring-brand-blue"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {`Gabung dengan Data Lama (${pratinjauImport.totalSetelahGabungHilang.toLocaleString('id-ID')} berkas)`}
                        </p>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {`Mempertahankan ${pratinjauImport.berkasHilangCount.toLocaleString('id-ID')} berkas lama yang tidak tercantum di file baru (dengan penanda khusus).`}
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={batalPratinjauUnggah}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    Batal
                  </button>
                  <button
                    id="btn-terapkan-impor"
                    type="button"
                    onClick={() => {
                      const info = pratinjauImport;
                      const modeDipilih = modeImpor;
                      batalPratinjauUnggah();
                      onTerapkanUnggahan(info, modeDipilih);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-semibold shadow-blue-glow transition-smooth"
                  >
                    {modeImpor === 'GANTI_PENUH'
                      ? `Terapkan Ganti Penuh (${pratinjauImport.jumlahValidBaru.toLocaleString('id-ID')} Berkas)`
                      : `Terapkan Gabung (${pratinjauImport.totalSetelahGabungHilang.toLocaleString('id-ID')} Berkas)`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
