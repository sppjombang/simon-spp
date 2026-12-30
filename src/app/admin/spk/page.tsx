'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppShell, type ShellMeta } from '@/components/AppShell';
import DataLoadErrorCard from '@/components/DataLoadErrorCard';
import SpkInputView from '@/components/SpkInputView';
import {
  DEFAULT_SPK_MASTER_PU_BAKU,
  DEFAULT_SPK_PEMETAAN_PERMOHONAN,
  DEFAULT_SPK_PEMETAAN_PU,
} from '@/data/constants';
import { invalidateClientDataCache } from '@/lib/client-data-cache';
import {
  bangunLookupWilayahSpk,
  type ValidasiWilayahDesaLookup,
} from '@/lib/spk-engine';
import type {
  FiturDesaMeta,
  GoogleSheetConfig,
  SpkCommitItemInput,
  SpkCommitResponse,
  SpkConfig,
  SpkExistingIndexItem,
  SpkPreflightResponse,
} from '@/types/simon';

interface SpkBootstrapPayload {
  ok: boolean;
  spkConfig: SpkConfig;
  googleSheet: GoogleSheetConfig | null;
  twoWayReady: boolean;
  masterPU: string[];
  masterPermohonan: string[];
  existingIndex: SpkExistingIndexItem[];
  shellMeta?: ShellMeta;
  message?: string;
}

export default function AdminSpkPage() {
  const router = useRouter();
  const { showToast, setShellMeta } = useAppShell();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>(undefined);
  const [reloadTick, setReloadTick] = useState(0);

  const [spkConfig, setSpkConfig] = useState<SpkConfig>({
    pemetaanPU: DEFAULT_SPK_PEMETAAN_PU,
    pemetaanPermohonan: DEFAULT_SPK_PEMETAAN_PERMOHONAN,
  });
  const [googleSheetConfig, setGoogleSheetConfig] = useState<GoogleSheetConfig | null>(null);
  const [twoWayReady, setTwoWayReady] = useState(false);
  const [masterPU, setMasterPU] = useState<string[]>(DEFAULT_SPK_MASTER_PU_BAKU);
  const [masterPermohonan, setMasterPermohonan] = useState<string[]>([]);
  const [existingIndex, setExistingIndex] = useState<SpkExistingIndexItem[]>([]);
  const [wilayahLookup, setWilayahLookup] = useState<ValidasiWilayahDesaLookup | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/admin/spk', { cache: 'no-store' });
        const data = (await res.json().catch(() => ({}))) as Partial<SpkBootstrapPayload>;
        if (!active) return;
        if (!res.ok || !data.ok) {
          setErrorStatus(res.status);
          setErrorMsg(data.message || 'Gagal memuat data awal Input SPK.');
          return;
        }
        setErrorMsg(null);
        setErrorStatus(undefined);
        if (data.spkConfig) setSpkConfig(data.spkConfig);
        setGoogleSheetConfig(data.googleSheet ?? null);
        setTwoWayReady(Boolean(data.twoWayReady));
        if (Array.isArray(data.masterPU)) setMasterPU(data.masterPU);
        if (Array.isArray(data.masterPermohonan)) setMasterPermohonan(data.masterPermohonan);
        if (Array.isArray(data.existingIndex)) setExistingIndex(data.existingIndex);
        if (data.shellMeta) setShellMeta(data.shellMeta);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [setShellMeta, reloadTick]);

  // Muat referensi 306 desa Kab. Jombang untuk validasi wilayah non-blocking
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/geo/jombang-desa.topojson', { cache: 'force-cache' });
        if (!res.ok) return;
        const topo = (await res.json()) as {
          objects?: {
            desa?: {
              geometries?: { properties?: FiturDesaMeta }[];
            };
          };
        };
        const geometries = topo.objects?.desa?.geometries;
        if (!active || !Array.isArray(geometries)) return;
        const metas = geometries
          .map((g) => g.properties)
          .filter((p): p is FiturDesaMeta => Boolean(p && p.key));
        setWilayahLookup(bangunLookupWilayahSpk(metas));
      } catch {
        // Non-fatal: validasi peta bersifat opsional
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSaveSpkConfig = async (nextConfig: SpkConfig): Promise<boolean> => {
    try {
      const res = await fetch('/api/admin/spk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextConfig),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        spkConfig?: SpkConfig;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.spkConfig) {
        showToast(data.message || 'Gagal menyimpan kamus pemetaan SPK.');
        return false;
      }
      setSpkConfig(data.spkConfig);
      showToast('Kamus pemetaan PU dan Permohonan SPK berhasil disimpan.');
      return true;
    } catch {
      showToast('Terjadi kesalahan jaringan saat menyimpan kamus pemetaan.');
      return false;
    }
  };

  const handlePreflightCheck = async (
    items: { noBerkas: string; tahun: string; nama: string }[]
  ): Promise<SpkPreflightResponse | null> => {
    try {
      const res = await fetch('/api/admin/spk/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const raw = (await res.json().catch(() => null)) as
        | (Partial<SpkPreflightResponse> & { error?: string })
        | null;
      if (!raw) {
        showToast(`Gagal membaca hasil cek baris live (HTTP ${res.status}).`);
        return null;
      }
      const normalized: SpkPreflightResponse = {
        ok: Boolean(res.ok && raw.ok),
        ...(raw.code ? { code: raw.code } : {}),
        message:
          raw.message ||
          raw.error ||
          (res.ok ? 'Pengecekan baris live selesai.' : `Gagal mengecek baris (HTTP ${res.status}).`),
        ...(raw.checkedAt ? { checkedAt: raw.checkedAt } : {}),
        ...(raw.sheetName ? { sheetName: raw.sheetName } : {}),
        ...(typeof raw.lastDataRow === 'number' ? { lastDataRow: raw.lastDataRow } : {}),
        ...(typeof raw.nextStartRow === 'number' ? { nextStartRow: raw.nextStartRow } : {}),
        ...(typeof raw.nextEndRow === 'number' ? { nextEndRow: raw.nextEndRow } : {}),
        ...(typeof raw.readyCount === 'number' ? { readyCount: raw.readyCount } : {}),
        lastRowSummary: raw.lastRowSummary ?? null,
        liveDuplicates: Array.isArray(raw.liveDuplicates) ? raw.liveDuplicates : [],
      };
      showToast(normalized.message);
      return normalized;
    } catch {
      showToast('Gagal menghubungi server untuk cek baris live.');
      return null;
    }
  };

  const handleCommitSpk = async (
    items: SpkCommitItemInput[],
    options?: { skipSheetsSync?: boolean }
  ): Promise<SpkCommitResponse | null> => {
    try {
      const res = await fetch('/api/admin/spk/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          skipSheetsSync: Boolean(options?.skipSheetsSync),
        }),
      });
      const rawData = (await res.json().catch(() => null)) as
        | (Partial<SpkCommitResponse> & { shellMeta?: ShellMeta; error?: string })
        | null;

      if (!rawData) {
        showToast(`Respons server tidak dapat dibaca (HTTP ${res.status}).`);
        return null;
      }

      const normalized: SpkCommitResponse = {
        ok: Boolean(res.ok && rawData.ok),
        ...(rawData.code ? { code: rawData.code } : {}),
        message:
          rawData.message ||
          rawData.error ||
          (res.ok ? 'Selesai memproses berkas SPK.' : `Pengiriman gagal (HTTP ${res.status}).`),
        insertedCount: Number(rawData.insertedCount || 0),
        insertedRecords: Array.isArray(rawData.insertedRecords)
          ? rawData.insertedRecords
          : [],
        verifiedRows: Array.isArray(rawData.verifiedRows) ? rawData.verifiedRows : [],
        skippedDuplicates: Array.isArray(rawData.skippedDuplicates)
          ? rawData.skippedDuplicates
          : [],
        sheetSync: rawData.sheetSync ?? {
          attempted: false,
          ok: Boolean(res.ok && rawData.ok),
        },
        ...(rawData.sheetRange ? { sheetRange: rawData.sheetRange } : {}),
      };

      if (rawData.shellMeta) {
        setShellMeta(rawData.shellMeta);
      }

      if (normalized.ok && normalized.insertedCount > 0) {
        invalidateClientDataCache();
        setExistingIndex((prev) => [
          ...normalized.insertedRecords.map((r) => ({
            id: r.id,
            noBerkas: r.noBerkas,
            tahun: r.tahun,
            berkas: r.berkas,
            ...(typeof r.rowExcel === 'number' ? { rowExcel: r.rowExcel } : {}),
            nama: r.nama,
            posisiAsli: r.posisiAsli,
            tglSPKISO: r.tglSPKISO,
          })),
          ...prev,
        ]);
        showToast(normalized.message);
      } else {
        showToast(normalized.message || 'Pengiriman SPK belum berhasil.');
      }

      return normalized;
    } catch {
      showToast('Gagal menghubungi server saat mengirim berkas SPK.');
      return null;
    }
  };

  if (loading && existingIndex.length === 0) {
    return (
      <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-8 shadow-card text-sm text-slate-500 dark:text-slate-400">
        Memuat halaman Input SPK (Data Ukur ke OPNAME)...
      </div>
    );
  }

  if (errorMsg && existingIndex.length === 0) {
    return (
      <DataLoadErrorCard
        title="Gagal memuat halaman Input SPK"
        message={errorMsg}
        status={errorStatus}
        onRetry={() => {
          setLoading(true);
          setErrorMsg(null);
          setReloadTick((n) => n + 1);
        }}
      />
    );
  }

  return (
    <SpkInputView
      spkConfig={spkConfig}
      googleSheetConfig={googleSheetConfig}
      twoWayReady={twoWayReady}
      masterPU={masterPU}
      masterPermohonan={masterPermohonan}
      existingIndex={existingIndex}
      wilayahLookup={wilayahLookup}
      onSaveSpkConfig={handleSaveSpkConfig}
      onPreflightCheck={handlePreflightCheck}
      onCommitSpk={handleCommitSpk}
      onRefreshServerData={() => {
        setLoading(true);
        setReloadTick((n) => n + 1);
      }}
      onBukaKelola={() => router.push('/admin/kelola')}
      onBukaPerubahan={() => router.push('/admin/perubahan')}
      onBukaPengaturanSheets={() => router.push('/admin/unggah')}
      onToast={showToast}
    />
  );
}
