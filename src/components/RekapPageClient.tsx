'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppShell } from '@/components/AppShell';
import DataLoadErrorCard from '@/components/DataLoadErrorCard';
import RekapView from '@/components/RekapView';
import {
  ClientFetchError,
  fetchBerkasPayload,
  getCachedBerkasPayload,
  isCacheStale,
  type ClientCacheScope,
} from '@/lib/client-data-cache';
import type { BerkasRecord } from '@/types/simon';

export default function RekapPageClient({
  apiUrl = '/api/rekap',
  pantauBase = '/pantau',
}: {
  apiUrl?: string;
  pantauBase?: string;
}) {
  const router = useRouter();
  const { showToast, setShellMeta } = useAppShell();
  const cacheScope: ClientCacheScope = apiUrl.startsWith('/api/admin') ? 'admin' : 'public';

  const [daftarBerkas, setDaftarBerkas] = useState<BerkasRecord[]>(
    () => getCachedBerkasPayload(cacheScope)?.daftarBerkas ?? []
  );
  const [loading, setLoading] = useState(() => !getCachedBerkasPayload(cacheScope));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>(undefined);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    const cached = getCachedBerkasPayload(cacheScope);
    if (cached) {
      setDaftarBerkas(cached.daftarBerkas);
      setShellMeta({
        jumlahBerkas: cached.daftarBerkas.length,
        stats: cached.stats,
        versiAktifObj: cached.versiAktifObj,
      });
      setLoading(false);
      setErrorMsg(null);
      setErrorStatus(undefined);
      if (reloadTick === 0 && !isCacheStale(cached)) {
        return () => {
          active = false;
        };
      }
    } else {
      setLoading(true);
    }

    (async () => {
      try {
        const payload = await fetchBerkasPayload(cacheScope, apiUrl, {
          force: reloadTick > 0,
        });
        if (!active) return;
        setDaftarBerkas(payload.daftarBerkas);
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
          err instanceof Error ? err.message : 'Gagal memuat data Rekap & Tunggakan.';
        const status = err instanceof ClientFetchError ? err.status : undefined;
        if (!getCachedBerkasPayload(cacheScope)) {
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
  }, [apiUrl, cacheScope, reloadTick, setShellMeta, showToast]);

  if (loading && daftarBerkas.length === 0) {
    return (
      <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-8 shadow-card text-sm text-slate-500 dark:text-slate-400">
        Memuat data Rekap &amp; Tunggakan...
      </div>
    );
  }

  if (errorMsg && daftarBerkas.length === 0) {
    return (
      <DataLoadErrorCard
        title="Gagal memuat data Rekap & Tunggakan"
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
    <RekapView
      daftarBerkas={daftarBerkas}
      onKembaliPantau={() => router.push(pantauBase)}
      onLihatBerkasPU={(namaPU) => {
        router.push(`${pantauBase}?pu=${encodeURIComponent(namaPU)}&urut=TERLAMA_POSISI`);
      }}
      onLihatBerkasPG={(namaPG) => {
        router.push(`${pantauBase}?pg=${encodeURIComponent(namaPG)}&urut=TERLAMA_POSISI`);
      }}
      onLihatBerkasPermohonan={(perm) => {
        router.push(`${pantauBase}?permohonan=${encodeURIComponent(perm)}&urut=TERLAMA_POSISI`);
      }}
      onLihatBerkasWilayah={(kec, desa) => {
        const params = new URLSearchParams();
        if (kec && kec !== 'TANPA KECAMATAN') params.set('kecamatan', kec);
        if (desa && desa !== 'TANPA DESA') params.set('desa', desa);
        params.set('urut', 'TERLAMA_POSISI');
        router.push(`${pantauBase}?${params.toString()}`);
      }}
      onBukaPetaWilayah={
        pantauBase.startsWith('/admin')
          ? undefined
          : (kec, desa) => {
              const params = new URLSearchParams();
              if (kec && kec !== 'TANPA KECAMATAN') params.set('kecamatan', kec);
              if (desa && desa !== 'TANPA DESA') params.set('desa', desa);
              const qs = params.toString();
              router.push(qs ? `/peta?${qs}` : '/peta');
            }
      }
      onLihatTahapan={(kodeTahapan) => {
        router.push(
          `${pantauBase}?kondisi=${encodeURIComponent(kodeTahapan)}&urut=TERLAMA_POSISI`
        );
      }}
      onToast={showToast}
    />
  );
}
