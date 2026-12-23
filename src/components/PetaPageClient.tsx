'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FeatureCollection, Geometry } from 'geojson';
import * as topojsonClient from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { useAppShell } from '@/components/AppShell';
import DataLoadErrorCard from '@/components/DataLoadErrorCard';
import PetaSpasialView, {
  type JombangSpatialDataset,
  type KecamatanGeoMeta,
} from '@/components/PetaSpasialView';
import {
  ClientFetchError,
  fetchBerkasPayload,
  getCachedBerkasPayload,
  isCacheStale,
  type ClientCacheScope,
} from '@/lib/client-data-cache';
import { normalisasiKunciWilayah } from '@/lib/spatial-engine';
import type { BerkasRecord, FiturDesaMeta, MetrikPeta } from '@/types/simon';

interface JombangTopology extends Topology {
  objects: {
    desa: GeometryCollection<FiturDesaMeta>;
    kecamatan: GeometryCollection<KecamatanGeoMeta>;
  };
}

let cachedSpatialDataset: JombangSpatialDataset | null = null;
let inFlightSpatialPromise: Promise<JombangSpatialDataset> | null = null;

async function loadJombangSpatialDataset(): Promise<JombangSpatialDataset> {
  if (cachedSpatialDataset) return cachedSpatialDataset;
  if (inFlightSpatialPromise) return inFlightSpatialPromise;

  inFlightSpatialPromise = (async () => {
    const res = await fetch('/geo/jombang-desa.topojson', { cache: 'force-cache' });
    if (!res.ok) {
      throw new Error(`Gagal memuat data batas desa Kabupaten Jombang (HTTP ${res.status}).`);
    }
    const topo = (await res.json()) as JombangTopology;
    const desaCollection = topojsonClient.feature(
      topo,
      topo.objects.desa
    ) as unknown as FeatureCollection<Geometry, FiturDesaMeta>;
    const kecCollection = topojsonClient.feature(
      topo,
      topo.objects.kecamatan
    ) as unknown as FeatureCollection<Geometry, KecamatanGeoMeta>;
    const kecMesh = topojsonClient.mesh(topo, topo.objects.kecamatan);

    const parsed: JombangSpatialDataset = {
      desaCollection,
      kecCollection,
      kecMesh,
    };
    cachedSpatialDataset = parsed;
    return parsed;
  })().finally(() => {
    inFlightSpatialPromise = null;
  });

  return inFlightSpatialPromise;
}

const VALID_METRICS = new Set<MetrikPeta>([
  'total',
  'aktif',
  'belumSetorPU',
  'lebih14',
  'persenTuntas',
  'anomali',
]);

function PetaPageInner({
  apiUrl,
  pantauBase,
}: {
  apiUrl: string;
  pantauBase: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast, setShellMeta } = useAppShell();
  const cacheScope: ClientCacheScope = apiUrl.startsWith('/api/admin') ? 'admin' : 'public';

  const [daftarBerkas, setDaftarBerkas] = useState<BerkasRecord[]>(
    () => getCachedBerkasPayload(cacheScope)?.daftarBerkas ?? []
  );
  const [dataset, setDataset] = useState<JombangSpatialDataset | null>(
    () => cachedSpatialDataset
  );
  const [loadingBerkas, setLoadingBerkas] = useState(() => !getCachedBerkasPayload(cacheScope));
  const [loadingGeo, setLoadingGeo] = useState(() => !cachedSpatialDataset);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>(undefined);
  const [reloadTick, setReloadTick] = useState(0);

  // Muat TopoJSON batas desa (lazy + cached)
  useEffect(() => {
    if (cachedSpatialDataset) return;
    let active = true;
    (async () => {
      try {
        const parsed = await loadJombangSpatialDataset();
        if (!active) return;
        setDataset(parsed);
        setErrorMsg(null);
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal memuat peta batas wilayah Kabupaten Jombang.'
        );
      } finally {
        if (active) setLoadingGeo(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  // Muat data berkas (berbagi cache dengan Beranda / Pantau / Rekap)
  useEffect(() => {
    let active = true;
    const cached = getCachedBerkasPayload(cacheScope);
    if (cached) {
      setShellMeta({
        jumlahBerkas: cached.daftarBerkas.length,
        stats: cached.stats,
        versiAktifObj: cached.versiAktifObj,
      });
      if (reloadTick === 0 && !isCacheStale(cached)) {
        return () => {
          active = false;
        };
      }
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
          err instanceof Error ? err.message : 'Gagal memuat data berkas untuk Peta Spasial.';
        const status = err instanceof ClientFetchError ? err.status : undefined;
        if (!getCachedBerkasPayload(cacheScope)) {
          setErrorMsg(message);
          setErrorStatus(status);
        } else {
          showToast(message);
        }
      } finally {
        if (active) setLoadingBerkas(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [apiUrl, cacheScope, reloadTick, setShellMeta, showToast]);

  const rawKec = searchParams.get('kecamatan');
  const rawDesa = searchParams.get('desa');
  const rawMetric = searchParams.get('metric') as MetrikPeta | null;

  const normalizedParams = rawKec
    ? normalisasiKunciWilayah(rawKec, rawDesa || '')
    : null;
  const initialKecamatan = normalizedParams?.kecKey || 'ALL';
  const initialDesaKey =
    normalizedParams && rawDesa ? normalizedParams.compositeKey : '';
  const initialMetrik: MetrikPeta =
    rawMetric && VALID_METRICS.has(rawMetric) ? rawMetric : 'total';

  if ((loadingBerkas && daftarBerkas.length === 0) || (loadingGeo && !dataset)) {
    return (
      <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[22px] p-8 shadow-card space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-5 h-5 rounded-full border-2 border-brand-blue/30 border-t-brand-blue animate-spin" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            Memuat Peta Spasial 306 Desa Kabupaten Jombang...
          </p>
        </div>
        <div className="h-[460px] rounded-2xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse" />
      </div>
    );
  }

  if (errorMsg && (!dataset || daftarBerkas.length === 0)) {
    return (
      <DataLoadErrorCard
        title="Gagal memuat Peta Spasial SIMON SPP"
        message={errorMsg}
        status={errorStatus}
        onRetry={() => {
          setErrorMsg(null);
          setLoadingBerkas(daftarBerkas.length === 0);
          setLoadingGeo(!dataset);
          setReloadTick((n) => n + 1);
        }}
      />
    );
  }

  if (!dataset) return null;

  return (
    <PetaSpasialView
      daftarBerkas={daftarBerkas}
      dataset={dataset}
      initialKecamatan={initialKecamatan}
      initialDesaKey={initialDesaKey}
      initialMetrik={initialMetrik}
      onLihatBerkasWilayah={(kec, desa, extra) => {
        const params = new URLSearchParams();
        if (kec && kec !== 'ALL') params.set('kecamatan', kec);
        if (desa) params.set('desa', desa);
        if (extra?.pu) params.set('pu', extra.pu);
        if (extra?.pg) params.set('pg', extra.pg);
        if (extra?.status) params.set('status', extra.status);
        params.set('urut', 'TERLAMA_POSISI');
        router.push(`${pantauBase}?${params.toString()}`);
      }}
      onLihatBerkasQuery={(query) => {
        const params = new URLSearchParams();
        params.set('q', query);
        router.push(`${pantauBase}?${params.toString()}`);
      }}
      onToast={showToast}
    />
  );
}

export default function PetaPageClient({
  apiUrl = '/api/pantau',
  pantauBase = '/pantau',
}: {
  apiUrl?: string;
  pantauBase?: string;
}) {
  return (
    <Suspense
      fallback={
        <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[22px] p-8 shadow-card text-sm text-slate-500 dark:text-slate-400">
          Memuat Peta Spasial Kabupaten Jombang...
        </div>
      }
    >
      <PetaPageInner apiUrl={apiUrl} pantauBase={pantauBase} />
    </Suspense>
  );
}
