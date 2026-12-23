'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppShell, type ShellMeta } from '@/components/AppShell';
import DataLoadErrorCard from '@/components/DataLoadErrorCard';
import UnggahView from '@/components/UnggahView';
import {
  DEFAULT_NAMA_PETUGAS,
  DEFAULT_PEMETAAN_STATUS,
} from '@/data/constants';
import {
  ClientFetchError,
  fetchBerkasPayload,
  getCachedBerkasPayload,
  invalidateClientDataCache,
  isCacheStale,
} from '@/lib/client-data-cache';
import type {
  AliasPetugas,
  BerkasRecord,
  GoogleSheetConfig,
  ModeImpor,
  PemetaanStatus,
  PratinjauImport,
} from '@/types/simon';

export default function AdminUnggahPage() {
  const router = useRouter();
  const {
    peran,
    laporanSyncTerakhir,
    showToast,
    setShellMeta,
    openSyncReview,
    notifySyncCompleted,
  } = useAppShell();
  const [daftarBerkas, setDaftarBerkas] = useState<BerkasRecord[]>(
    () => getCachedBerkasPayload('admin')?.daftarBerkas ?? []
  );
  const [tabelPemetaanStatus, setTabelPemetaanStatus] = useState<PemetaanStatus[]>(
    () => getCachedBerkasPayload('admin')?.tabelPemetaanStatus ?? DEFAULT_PEMETAAN_STATUS
  );
  const [tabelNamaPetugas, setTabelNamaPetugas] = useState<AliasPetugas[]>(
    () => getCachedBerkasPayload('admin')?.tabelNamaPetugas ?? DEFAULT_NAMA_PETUGAS
  );
  const [petugasDikenal, setPetugasDikenal] = useState<string[]>(
    () => getCachedBerkasPayload('admin')?.petugasDikenal ?? []
  );
  const [loading, setLoading] = useState(() => !getCachedBerkasPayload('admin'));
  const [googleSheetConfig, setGoogleSheetConfig] = useState<GoogleSheetConfig | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>(undefined);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    const cachedAny = getCachedBerkasPayload('admin');
    const cachedFull = getCachedBerkasPayload('admin', true);
    if (cachedAny) {
      setDaftarBerkas(cachedAny.daftarBerkas);
      setTabelPemetaanStatus(cachedAny.tabelPemetaanStatus);
      if (cachedAny.tabelNamaPetugas) setTabelNamaPetugas(cachedAny.tabelNamaPetugas);
      if (cachedAny.petugasDikenal) setPetugasDikenal(cachedAny.petugasDikenal);
      setShellMeta({
        jumlahBerkas: cachedAny.daftarBerkas.length,
        stats: cachedAny.stats,
        versiAktifObj: cachedAny.versiAktifObj,
      });
      setLoading(false);
      setErrorMsg(null);
      setErrorStatus(undefined);
      if (reloadTick === 0 && cachedFull && !isCacheStale(cachedFull)) {
        return () => {
          active = false;
        };
      }
    } else {
      setLoading(true);
    }

    (async () => {
      try {
        const payload = await fetchBerkasPayload('admin', '/api/admin/berkas', {
          force: reloadTick > 0 || !cachedFull,
          requireAdminConfig: true,
        });
        if (!active) return;
        setDaftarBerkas(payload.daftarBerkas);
        setTabelPemetaanStatus(payload.tabelPemetaanStatus);
        if (payload.tabelNamaPetugas) setTabelNamaPetugas(payload.tabelNamaPetugas);
        if (payload.petugasDikenal) setPetugasDikenal(payload.petugasDikenal);
        setShellMeta({
          jumlahBerkas: payload.daftarBerkas.length,
          stats: payload.stats,
          versiAktifObj: payload.versiAktifObj,
        });
        setErrorMsg(null);
        setErrorStatus(undefined);
      } catch (err) {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : 'Gagal memuat data Impor Excel.';
        const status = err instanceof ClientFetchError ? err.status : undefined;
        if (!getCachedBerkasPayload('admin')) {
          setErrorMsg(message);
          setErrorStatus(status);
        } else {
          showToast(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadTick, setShellMeta, showToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/admin/unggah/sheets', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          googleSheet?: GoogleSheetConfig | null;
        } | null;
        if (active && data?.ok) {
          setGoogleSheetConfig(data.googleSheet ?? null);
        }
      } catch {
        // biarkan kosong jika konfigurasi belum dimuat
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const aturanCtx = useMemo(
    () => ({
      tabelPemetaanStatus,
      tabelNamaPetugas,
      petugasDikenal: new Set(petugasDikenal),
    }),
    [tabelPemetaanStatus, tabelNamaPetugas, petugasDikenal]
  );

  const handleResetOpnameBawaan = async () => {
    const res = await fetch('/api/admin/unggah/reset', { method: 'POST' });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      jumlah?: number;
      message?: string;
      shellMeta?: ShellMeta;
    };
    if (!res.ok || !data.ok) {
      showToast(data.message || 'Gagal mereset data bawaan.');
      return;
    }
    invalidateClientDataCache();
    if (data.shellMeta) setShellMeta(data.shellMeta);
    showToast(
      `Data berhasil direset ke ${Number(data.jumlah || 0).toLocaleString(
        'id-ID'
      )} berkas bawaan OPNAME.`
    );
    router.push('/admin/pantau');
  };

  const handleTerapkanUnggahan = async (
    info: PratinjauImport,
    modeImpor: ModeImpor
  ) => {
    const sumberData = (
      modeImpor === 'GANTI_PENUH' ? info.hasilBerkasBaruOnly : info.hasilBerkas
    ).map((b) => (b.tahapan && b.tahapan.length > 0 ? { ...b, tahapan: [] } : b));
    const res = await fetch('/api/admin/unggah', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        namaFile: info.namaFile,
        modeImpor,
        daftarBerkas: sumberData,
        ringkasanTemuan: {
          barisKosongDilewati: info.barisKosongDilewati,
          barisErrorDilewati: info.barisErrorDilewati,
          berkasHilangCount: info.berkasHilangCount,
          daftarDuplikat: info.daftarDuplikat,
          daftarAnomaliJanggal: info.daftarAnomaliJanggal,
          namaBaruList: info.namaBaruList,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      jumlah?: number;
      message?: string;
      shellMeta?: ShellMeta;
    };
    if (!res.ok || !data.ok) {
      showToast(data.message || 'Gagal menerapkan unggahan.');
      return;
    }
    invalidateClientDataCache();
    if (data.shellMeta) setShellMeta(data.shellMeta);
    showToast(
      `Data dari "${info.namaFile}" (${Number(data.jumlah || 0).toLocaleString(
        'id-ID'
      )} berkas • ${modeImpor === 'GANTI_PENUH' ? 'Ganti Penuh' : 'Gabung'}) berhasil diterapkan.`
    );
    router.push('/admin/pantau');
  };

  if (loading && daftarBerkas.length === 0) {
    return (
      <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-8 shadow-card text-sm text-slate-500 dark:text-slate-400">
        Memuat halaman Impor Excel...
      </div>
    );
  }

  if (errorMsg && daftarBerkas.length === 0) {
    return (
      <DataLoadErrorCard
        title="Gagal memuat halaman Impor Excel"
        message={errorMsg}
        status={errorStatus}
        onRetry={() => {
          setErrorMsg(null);
          setLoading(true);
          setReloadTick((n) => n + 1);
        }}
      />
    );
  }

  return (
    <UnggahView
      peran={peran}
      daftarBerkasLama={daftarBerkas}
      aturanCtx={aturanCtx}
      initialGoogleSheet={googleSheetConfig}
      laporanSyncTerakhir={laporanSyncTerakhir}
      onGoogleSheetSaved={setGoogleSheetConfig}
      onSyncApplied={(shellMeta, opts) => {
        invalidateClientDataCache();
        if (opts?.fromManual) {
          notifySyncCompleted(shellMeta, {
            fromManual: true,
            changed: opts.changed,
          });
        } else if (shellMeta) {
          setShellMeta(shellMeta);
        }
        setReloadTick((n) => n + 1);
      }}
      onBukaTinjauSync={openSyncReview}
      onKembaliPantau={() => router.push('/admin/pantau')}
      onResetOpnameBawaan={handleResetOpnameBawaan}
      onTerapkanUnggahan={handleTerapkanUnggahan}
      onToast={showToast}
    />
  );
}
