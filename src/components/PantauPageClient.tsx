'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppShell } from '@/components/AppShell';
import BerkasDetailDrawer from '@/components/BerkasDetailDrawer';
import DataLoadErrorCard from '@/components/DataLoadErrorCard';
import KpiCardsSection from '@/components/KpiCardsSection';
import KpiListModal from '@/components/KpiListModal';
import PantauTableSection from '@/components/PantauTableSection';
import {
  DEFAULT_PEMETAAN_STATUS,
  DEFAULT_TAMPILAN_KOLOM_USER,
  STATUS_STANDAR_LIST,
} from '@/data/constants';
import {
  ClientFetchError,
  fetchBerkasPayload,
  getCachedBerkasPayload,
  isCacheStale,
  type ClientCacheScope,
} from '@/lib/client-data-cache';
import {
  adalahAntreKasi,
  adalahAntreKorsub,
  adalahBelumSetorPU,
  adalahKasiBelumSelesai,
  adalahProsesPG,
  adalahStatusTuntas,
  adalahTanggalISOValid,
  adalahVerifikasiKorsub,
  cocokFilterVerifikasiKorsub,
  cocokRentangBulan,
  eksporKeExcelOpname,
  formatLabelStatus,
  formatRentangBulanTeks,
  hitungRingkasanFilterKorsub,
  normalisasiNamaTeks,
  normalisasiRentangBulan,
  urutkanDaftarBerkas,
} from '@/lib/berkas-engine';
import type {
  BerkasRecord,
  PemetaanStatus,
  RiwayatUnggahanItem,
  StatistikData,
  TampilanKolomUser,
  UrutanBerkas,
} from '@/types/simon';

const EMPTY_STATS: StatistikData = {
  total: 0,
  perStatus: {},
  ganda: 0,
  janggal: 0,
  lebih14: 0,
  tidakDiUnggahan: 0,
};

interface CachedPantauOpsi {
  opsiKecamatan: string[];
  opsiDesa: string[];
  opsiPermohonan: string[];
  opsiPetugas: string[];
  opsiNamaPU: [string, number][];
  jumlahTanpaPU: number;
  opsiNamaPG: [string, number][];
  jumlahTanpaPG: number;
  opsiTahunPosisi: number[];
}

const pantauOpsiAllCache = new WeakMap<BerkasRecord[], CachedPantauOpsi>();

function normalisasiStatusParam(raw: string | null): string {
  if (!raw) return 'ALL';
  return raw === 'Proses SPP' ? 'Diproses SPP' : raw;
}

function normalisasiKorsubParam(raw: string | null): string {
  if (raw === 'TEMATIK' || raw === 'SURVEI') return raw;
  return 'ALL';
}

function normalisasiKondisiParam(raw: string | null, korsubRaw?: string | null): string {
  if (!raw || raw === 'LEBIH_14_HARI') {
    return korsubRaw === 'SUDAH_KORSUB' ? 'VERIFIKASI_KORSUB' : 'ALL';
  }
  return raw;
}

function normalisasiBulanParam(raw: string | null): string | null {
  return raw && /^\d{4}-\d{2}$/.test(raw) ? raw : null;
}

function PantauContent({ apiBase }: { apiBase: string }) {
  const searchParams = useSearchParams();
  const { peran, showToast, setShellMeta, navigateTo } = useAppShell();
  const cacheScope: ClientCacheScope = apiBase.startsWith('/api/admin') ? 'admin' : 'public';

  const [daftarBerkas, setDaftarBerkas] = useState<BerkasRecord[]>(
    () => getCachedBerkasPayload(cacheScope)?.daftarBerkas ?? []
  );
  const [stats, setStats] = useState<StatistikData>(
    () => getCachedBerkasPayload(cacheScope)?.stats ?? EMPTY_STATS
  );
  const [bolehLihatKet, setBolehLihatKet] = useState(
    () => getCachedBerkasPayload(cacheScope)?.bolehLihatKet ?? true
  );
  const [tampilanKolom, setTampilanKolom] = useState<TampilanKolomUser>(
    () => getCachedBerkasPayload(cacheScope)?.tampilanKolom ?? DEFAULT_TAMPILAN_KOLOM_USER
  );
  const [tabelPemetaanStatus, setTabelPemetaanStatus] = useState<PemetaanStatus[]>(
    () => getCachedBerkasPayload(cacheScope)?.tabelPemetaanStatus ?? DEFAULT_PEMETAAN_STATUS
  );
  const [loading, setLoading] = useState(() => !getCachedBerkasPayload(cacheScope));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>(undefined);
  const [reloadTick, setReloadTick] = useState(0);

  const [kartuKpiAktif, setKartuKpiAktif] = useState<string | null>(null);
  const [irisanDonatAktif, setIrisanDonatAktif] = useState<string | null>(
    () => searchParams.get('donat') || null
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    () => normalisasiStatusParam(searchParams.get('status'))
  );
  const [bulanPosisiFilter, setBulanPosisiFilter] = useState<string | null>(
    () => normalisasiBulanParam(searchParams.get('bulan'))
  );
  const [periodeBulanDari, setPeriodeBulanDari] = useState<string>('');
  const [periodeBulanSampai, setPeriodeBulanSampai] = useState<string>('');
  const [kataKunci, setKataKunci] = useState(() => searchParams.get('q') || '');
  const [kecamatan, setKecamatan] = useState(
    () => searchParams.get('kecamatan') || 'ALL'
  );
  const [desaFilter, setDesaFilter] = useState(
    () => searchParams.get('desa') || 'ALL'
  );
  const [permohonan, setPermohonan] = useState(
    () => searchParams.get('permohonan') || 'ALL'
  );
  const [petugas, setPetugas] = useState('ALL');
  const [namaPUFilter, setNamaPUFilter] = useState(
    () => searchParams.get('pu') || 'ALL'
  );
  const [namaPGFilter, setNamaPGFilter] = useState(
    () => searchParams.get('pg') || 'ALL'
  );
  const [verifikasiKorsubFilter, setVerifikasiKorsubFilter] = useState(
    () => normalisasiKorsubParam(searchParams.get('korsub'))
  );
  const [kondisiKhusus, setKondisiKhusus] = useState(
    () => normalisasiKondisiParam(searchParams.get('kondisi'), searchParams.get('korsub'))
  );
  const [modeUrutPantau, setModeUrutPantau] = useState<UrutanBerkas>(
    () => (searchParams.get('urut') as UrutanBerkas) || 'DEFAULT'
  );
  const [halamanTabel, setHalamanTabel] = useState(1);

  const [kpiModalKunci, setKpiModalKunci] = useState<string | null>(null);
  const [kpiModalSubFilter, setKpiModalSubFilter] = useState<string>('SEMUA');
  const [kpiModalCari, setKpiModalCari] = useState('');
  const [kpiModalHalaman, setKpiModalHalaman] = useState(1);
  const [drawerBerkasId, setDrawerBerkasId] = useState<string | null>(null);
  const [drawerBerkasDetail, setDrawerBerkasDetail] = useState<BerkasRecord | null>(null);
  const activeDrawerIdRef = useRef<string | null>(null);
  const drawerAbortRef = useRef<AbortController | null>(null);
  const isFirstSearchEffectRef = useRef(true);

  useEffect(() => {
    if (isFirstSearchEffectRef.current) {
      isFirstSearchEffectRef.current = false;
      return;
    }

    setKartuKpiAktif(null);
    setBulanPosisiFilter(normalisasiBulanParam(searchParams.get('bulan')));
    setKataKunci(searchParams.get('q') || '');
    setKondisiKhusus(
      normalisasiKondisiParam(searchParams.get('kondisi'), searchParams.get('korsub'))
    );
    setStatusFilter(normalisasiStatusParam(searchParams.get('status')));
    setIrisanDonatAktif(searchParams.get('donat') || null);
    setNamaPUFilter(searchParams.get('pu') || 'ALL');
    setNamaPGFilter(searchParams.get('pg') || 'ALL');
    setVerifikasiKorsubFilter(normalisasiKorsubParam(searchParams.get('korsub')));
    setPermohonan(searchParams.get('permohonan') || 'ALL');
    setKecamatan(searchParams.get('kecamatan') || 'ALL');
    setDesaFilter(searchParams.get('desa') || 'ALL');
    setModeUrutPantau((searchParams.get('urut') as UrutanBerkas) || 'DEFAULT');
    setHalamanTabel(1);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const cached = getCachedBerkasPayload(cacheScope);
    if (cached) {
      setDaftarBerkas(cached.daftarBerkas);
      setStats(cached.stats);
      setBolehLihatKet(cached.bolehLihatKet);
      setTampilanKolom(cached.tampilanKolom);
      setTabelPemetaanStatus(cached.tabelPemetaanStatus);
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
        const payload = await fetchBerkasPayload(cacheScope, apiBase, {
          force: reloadTick > 0,
        });
        if (!active) return;
        setDaftarBerkas(payload.daftarBerkas);
        setStats(payload.stats);
        setBolehLihatKet(payload.bolehLihatKet);
        setTampilanKolom(payload.tampilanKolom);
        setTabelPemetaanStatus(payload.tabelPemetaanStatus);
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
          err instanceof Error ? err.message : 'Gagal memuat data Pantau Berkas.';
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
  }, [apiBase, cacheScope, reloadTick, setShellMeta, showToast]);

  const tutupRincianBerkas = useCallback(() => {
    activeDrawerIdRef.current = null;
    if (drawerAbortRef.current) {
      drawerAbortRef.current.abort();
      drawerAbortRef.current = null;
    }
    setDrawerBerkasId(null);
    setDrawerBerkasDetail(null);
  }, []);

  useEffect(() => {
    if (!drawerBerkasId && !kpiModalKunci) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (drawerBerkasId) tutupRincianBerkas();
      else if (kpiModalKunci) setKpiModalKunci(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerBerkasId, kpiModalKunci, tutupRincianBerkas]);

  const bukaRincianBerkas = useCallback(
    async (id: string) => {
      activeDrawerIdRef.current = id;
      if (drawerAbortRef.current) drawerAbortRef.current.abort();
      const controller = new AbortController();
      drawerAbortRef.current = controller;

      setDrawerBerkasId(id);
      const localFound = daftarBerkas.find((b) => b.id === id) || null;
      setDrawerBerkasDetail(localFound);
      try {
        const res = await fetch(`${apiBase}/${encodeURIComponent(id)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (res.ok && activeDrawerIdRef.current === id) {
          const data = (await res.json()) as {
            berkas?: BerkasRecord;
            bolehLihatKet?: boolean;
            tampilanKolom?: Partial<TampilanKolomUser>;
          };
          if (typeof data.bolehLihatKet === 'boolean') {
            setBolehLihatKet(data.bolehLihatKet);
          }
          if (data.tampilanKolom) {
            const rawKolom = data.tampilanKolom;
            setTampilanKolom((prev) => ({
              keterangan:
                typeof rawKolom.keterangan === 'boolean'
                  ? rawKolom.keterangan
                  : typeof data.bolehLihatKet === 'boolean'
                  ? data.bolehLihatKet
                  : prev.keterangan,
              lamaDiPosisiTerakhir:
                typeof rawKolom.lamaDiPosisiTerakhir === 'boolean'
                  ? rawKolom.lamaDiPosisiTerakhir
                  : prev.lamaDiPosisiTerakhir,
              statusStandar:
                typeof rawKolom.statusStandar === 'boolean'
                  ? rawKolom.statusStandar
                  : prev.statusStandar,
              tulisanAsliPosisi:
                typeof rawKolom.tulisanAsliPosisi === 'boolean'
                  ? rawKolom.tulisanAsliPosisi
                  : prev.tulisanAsliPosisi,
            }));
          }
          if (data.berkas && activeDrawerIdRef.current === id) {
            setDrawerBerkasDetail(data.berkas);
          }
        }
      } catch {
        // fallback ke data lokal / abaikan abort
      }
    },
    [apiBase, daftarBerkas]
  );

  const handleHapusSemuaPilihan = (tanpaToast = false) => {
    setKartuKpiAktif(null);
    setIrisanDonatAktif(null);
    setBulanPosisiFilter(null);
    setPeriodeBulanDari('');
    setPeriodeBulanSampai('');
    setStatusFilter('ALL');
    setKataKunci('');
    setKecamatan('ALL');
    setDesaFilter('ALL');
    setPermohonan('ALL');
    setPetugas('ALL');
    setNamaPUFilter('ALL');
    setNamaPGFilter('ALL');
    setVerifikasiKorsubFilter('ALL');
    setKondisiKhusus('ALL');
    setModeUrutPantau('DEFAULT');
    setHalamanTabel(1);
    if (!tanpaToast) showToast('Semua pilihan saring data telah dihapus');
  };

  const {
    opsiKecamatan,
    opsiDesa,
    opsiPermohonan,
    opsiPetugas,
    opsiNamaPU,
    jumlahTanpaPU,
    opsiNamaPG,
    jumlahTanpaPG,
    opsiTahunPosisi,
  } = useMemo(() => {
    if (kecamatan === 'ALL') {
      const cachedOpsi = pantauOpsiAllCache.get(daftarBerkas);
      if (cachedOpsi) return cachedOpsi;
    }

    const setKec = new Set<string>();
    const setDesa = new Set<string>();
    const setPerm = new Set<string>();
    const setPet = new Set<string>();
    const mapPU = new Map<string, number>();
    const mapPG = new Map<string, number>();
    let tanpaPU = 0;
    let tanpaPG = 0;
    const setThn = new Set<number>();

    daftarBerkas.forEach((b) => {
      if (b.kecamatan && b.kecamatan !== '-') setKec.add(b.kecamatan);
      const desaNorm = normalisasiNamaTeks(b.desa || '');
      if (desaNorm && desaNorm !== '-' && (kecamatan === 'ALL' || b.kecamatan === kecamatan)) {
        setDesa.add(desaNorm);
      }
      const permNorm = normalisasiNamaTeks(b.permohonan || '');
      if (permNorm && permNorm !== '-') setPerm.add(permNorm);
      if (b.petugas && b.petugas !== '-' && !/^ALIH\s*MEDIA\b/i.test(b.petugas)) {
        setPet.add(b.petugas);
      }
      const adalahBerkasUkur = Boolean(b.noBerkasUkur || !b.nonUkur);
      const puNorm = normalisasiNamaTeks(b.namaPU || '');
      if (!puNorm) tanpaPU += 1;
      else if (adalahBerkasUkur) mapPU.set(puNorm, (mapPU.get(puNorm) || 0) + 1);

      const pgNorm = normalisasiNamaTeks(b.namaPG || '');
      if (!pgNorm) tanpaPG += 1;
      else mapPG.set(pgNorm, (mapPG.get(pgNorm) || 0) + 1);

      if (adalahTanggalISOValid(b.tanggalPosisiISO)) {
        setThn.add(Number(b.tanggalPosisiISO.slice(0, 4)));
      }
    });

    const sortId = (s: Set<string>) =>
      Array.from(s)
        .filter((v) => v && v !== '-')
        .sort((a, b) => a.localeCompare(b, 'id'));

    const computed: CachedPantauOpsi = {
      opsiKecamatan: sortId(setKec),
      opsiDesa: sortId(setDesa),
      opsiPermohonan: sortId(setPerm),
      opsiPetugas: sortId(setPet),
      opsiNamaPU: Array.from(mapPU.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id')),
      jumlahTanpaPU: tanpaPU,
      opsiNamaPG: Array.from(mapPG.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id')),
      jumlahTanpaPG: tanpaPG,
      opsiTahunPosisi: Array.from(setThn).sort((a, b) => a - b),
    };
    if (kecamatan === 'ALL') {
      pantauOpsiAllCache.set(daftarBerkas, computed);
    }
    return computed;
  }, [daftarBerkas, kecamatan]);

  const ringkasanKorsub = useMemo(
    () => hitungRingkasanFilterKorsub(daftarBerkas),
    [daftarBerkas]
  );

  const filterDataPantau = useCallback(() => {
    const q = kataKunci.trim().toLowerCase();
    if (
      !q &&
      !kartuKpiAktif &&
      !irisanDonatAktif &&
      statusFilter === 'ALL' &&
      kecamatan === 'ALL' &&
      desaFilter === 'ALL' &&
      permohonan === 'ALL' &&
      petugas === 'ALL' &&
      namaPUFilter === 'ALL' &&
      namaPGFilter === 'ALL' &&
      verifikasiKorsubFilter === 'ALL' &&
      !periodeBulanDari &&
      !periodeBulanSampai &&
      !bulanPosisiFilter &&
      kondisiKhusus === 'ALL'
    ) {
      return daftarBerkas;
    }
    return daftarBerkas.filter((b) => {
      const nomorGabung = `${b.noBerkas}/${b.tahun}`.toLowerCase();
      const cocokCari =
        !q ||
        nomorGabung.includes(q) ||
        String(b.noBerkas).toLowerCase().includes(q) ||
        String(b.noBerkasUkur || '').toLowerCase().includes(q) ||
        String(b.nonUkur || '').toLowerCase().includes(q) ||
        String(b.nama).toLowerCase().includes(q) ||
        String(b.namaPU || '').toLowerCase().includes(q) ||
        String(b.namaPG || '').toLowerCase().includes(q) ||
        String(b.desa || '').toLowerCase().includes(q) ||
        String(b.statusStandar || '').toLowerCase().includes(q) ||
        formatLabelStatus(b.statusStandar).toLowerCase().includes(q);

      let cocokKpi = true;
      if (kartuKpiAktif === 'SPP') cocokKpi = b.statusStandar === 'Diproses SPP';
      else if (kartuKpiAktif === 'DISURATI_TUTUP') {
        cocokKpi = b.statusStandar === 'Disurati' || b.statusStandar === 'Ditutup';
      } else if (kartuKpiAktif === 'SELESAI_GROUP') {
        cocokKpi = b.statusStandar === 'LOKET' || b.statusStandar === 'PHP';
      } else if (kartuKpiAktif === 'BELUM_SELESAI') {
        cocokKpi = !adalahStatusTuntas(b.statusStandar);
      }

      let cocokDonat = true;
      if (irisanDonatAktif === 'SPP') cocokDonat = b.statusStandar === 'Diproses SPP';
      else if (irisanDonatAktif === 'PHP') cocokDonat = b.statusStandar === 'PHP';
      else if (irisanDonatAktif === 'LOKET') cocokDonat = b.statusStandar === 'LOKET';
      else if (irisanDonatAktif === 'DISURATI_TUTUP') {
        cocokDonat = b.statusStandar === 'Disurati' || b.statusStandar === 'Ditutup';
      } else if (irisanDonatAktif === 'SP_BA_307') {
        cocokDonat = b.statusStandar === 'SP BA' || b.statusStandar === '307';
      } else if (irisanDonatAktif === 'MASALAH_LAIN') {
        cocokDonat = b.statusStandar === 'Bermasalah' || b.statusStandar === 'Lainnya';
      }

      const cocokStatus = statusFilter === 'ALL' || b.statusStandar === statusFilter;
      const cocokKec = kecamatan === 'ALL' || b.kecamatan === kecamatan;
      const cocokDesa =
        desaFilter === 'ALL' || normalisasiNamaTeks(b.desa || '') === desaFilter;
      const cocokPerm =
        permohonan === 'ALL' ||
        normalisasiNamaTeks(b.permohonan || '') === normalisasiNamaTeks(permohonan);
      const cocokPet = petugas === 'ALL' || b.petugas === petugas;

      let cocokPU = true;
      if (namaPUFilter !== 'ALL') {
        const puNorm = normalisasiNamaTeks(b.namaPU || '');
        const adalahBerkasUkur = Boolean(b.noBerkasUkur || !b.nonUkur);
        cocokPU =
          namaPUFilter === 'TANPA_PU' ? !puNorm : adalahBerkasUkur && puNorm === namaPUFilter;
      }

      let cocokPG = true;
      if (namaPGFilter !== 'ALL') {
        const pgNorm = normalisasiNamaTeks(b.namaPG || '');
        cocokPG = namaPGFilter === 'TANPA_PG' ? !pgNorm : pgNorm === namaPGFilter;
      }

      const cocokKorsub = cocokFilterVerifikasiKorsub(b, verifikasiKorsubFilter);

      const cocokPeriode = cocokRentangBulan(
        b.tanggalPosisiISO,
        periodeBulanDari,
        periodeBulanSampai
      );
      const cocokBulan =
        !bulanPosisiFilter ||
        (adalahTanggalISOValid(b.tanggalPosisiISO) &&
          b.tanggalPosisiISO.slice(0, 7) === bulanPosisiFilter);

        let cocokKhusus = true;
        if (kondisiKhusus === 'SELESAI_LOKET_PHP') {
          cocokKhusus = b.statusStandar === 'LOKET' || b.statusStandar === 'PHP';
        } else if (kondisiKhusus === 'BELUM_SELESAI_NON_LOKET_PHP') {
          cocokKhusus = b.statusStandar !== 'LOKET' && b.statusStandar !== 'PHP';
        } else if (kondisiKhusus === 'BELUM_SETOR_PU') {
          cocokKhusus = adalahBelumSetorPU(b);
        } else if (kondisiKhusus === 'PROSES_PG') {
          cocokKhusus = adalahProsesPG(b);
        } else if (kondisiKhusus === 'VERIFIKASI_KORSUB') {
          cocokKhusus = adalahVerifikasiKorsub(b);
        } else if (kondisiKhusus === 'ANTRE_KORSUB') {
          cocokKhusus = adalahAntreKorsub(b);
        } else if (kondisiKhusus === 'ANTRE_KASI') {
          cocokKhusus = adalahAntreKasi(b);
        } else if (kondisiKhusus === 'KASI_BELUM_SELESAI') {
          cocokKhusus = adalahKasiBelumSelesai(b);
        } else if (kondisiKhusus === 'DATA_JANGGAL') {
          cocokKhusus = b.tahunJanggal === true || b.tanggalJanggal === true;
        } else if (kondisiKhusus === 'TIDAK_DI_UNGGAHAN') {
          cocokKhusus = b.tidakDiUnggahanTerakhir === true;
        } else if (kondisiKhusus === 'BERKAS_GANDA') {
          cocokKhusus = b.berkasGanda === true;
        }

        return (
          cocokCari &&
          cocokKpi &&
          cocokDonat &&
          cocokStatus &&
          cocokKec &&
          cocokDesa &&
          cocokPerm &&
          cocokPet &&
          cocokPU &&
          cocokPG &&
          cocokKorsub &&
          cocokPeriode &&
          cocokBulan &&
          cocokKhusus
      );
    });
  }, [
    daftarBerkas,
    kataKunci,
    kartuKpiAktif,
    irisanDonatAktif,
    statusFilter,
    kecamatan,
    desaFilter,
    permohonan,
    petugas,
    namaPUFilter,
    namaPGFilter,
    verifikasiKorsubFilter,
    periodeBulanDari,
    periodeBulanSampai,
    bulanPosisiFilter,
    kondisiKhusus,
  ]);

  const dataTersaringPenuh = useMemo(() => filterDataPantau(), [filterDataPantau]);
  const dataTersaringTerurut = useMemo(
    () => urutkanDaftarBerkas(dataTersaringPenuh, modeUrutPantau),
    [dataTersaringPenuh, modeUrutPantau]
  );

  const handleTerapkanKpiModalKeTabel = () => {
    if (!kpiModalKunci) return;
    const kunci = kpiModalKunci;
    const sub = kpiModalSubFilter;
    const cari = kpiModalCari;
    setKpiModalKunci(null);
    setIrisanDonatAktif(null);
    setBulanPosisiFilter(null);
    setKataKunci(cari);
    setHalamanTabel(1);

    if (sub === 'SP_BA_307') {
      setKartuKpiAktif(null);
      setStatusFilter('ALL');
      setIrisanDonatAktif('SP_BA_307');
      setKondisiKhusus('ALL');
    } else if (sub === 'MASALAH_LAIN') {
      setKartuKpiAktif(null);
      setStatusFilter('ALL');
      setIrisanDonatAktif('MASALAH_LAIN');
      setKondisiKhusus('ALL');
    } else if (sub === 'AKTIF') {
      setKartuKpiAktif('BELUM_SELESAI');
      setStatusFilter('ALL');
      setKondisiKhusus('ALL');
    } else if ((STATUS_STANDAR_LIST as string[]).includes(sub)) {
      setKartuKpiAktif(null);
      setStatusFilter(sub);
      setKondisiKhusus('ALL');
    } else {
      setKartuKpiAktif(kunci);
      setStatusFilter('ALL');
      setKondisiKhusus('ALL');
    }

    const sec = document.getElementById('section-daftar-monitoring');
    if (sec && sec.scrollIntoView) {
      sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    showToast('Daftar tabel utama disaring ke kelompok kartu yang dipilih.');
  };

  if (loading && daftarBerkas.length === 0) {
    return (
      <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-8 shadow-card text-sm text-slate-500 dark:text-slate-400">
        Memuat data Pantau Berkas...
      </div>
    );
  }

  if (errorMsg && daftarBerkas.length === 0) {
    return (
      <DataLoadErrorCard
        title="Gagal memuat data Pantau Berkas"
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
    <>
      <div id="view-pantau" className="space-y-5">
        <KpiCardsSection
          stats={stats}
          kartuKpiAktif={kartuKpiAktif}
          onPilihKartu={(kunci) => {
            setKpiModalKunci(kunci);
            setKpiModalSubFilter('SEMUA');
            setKpiModalCari('');
            setKpiModalHalaman(1);
          }}
        />

        <PantauTableSection
          hasil={dataTersaringTerurut}
          totalSemuaBerkas={daftarBerkas.length}
          bolehLihatKet={bolehLihatKet}
          halamanTabel={halamanTabel}
          kataKunci={kataKunci}
          statusFilter={statusFilter}
          kecamatan={kecamatan}
          desaFilter={desaFilter}
          permohonan={permohonan}
          petugas={petugas}
          namaPUFilter={namaPUFilter}
          namaPGFilter={namaPGFilter}
          verifikasiKorsubFilter={verifikasiKorsubFilter}
          ringkasanKorsub={ringkasanKorsub}
          kondisiKhusus={kondisiKhusus}
          modeUrut={modeUrutPantau}
          kartuKpiAktif={kartuKpiAktif}
          irisanDonatAktif={irisanDonatAktif}
          bulanPosisiFilter={bulanPosisiFilter}
          periodeBulanDari={periodeBulanDari}
          periodeBulanSampai={periodeBulanSampai}
          tahunTersedia={opsiTahunPosisi}
          opsiKecamatan={opsiKecamatan}
          opsiDesa={opsiDesa}
          opsiPermohonan={opsiPermohonan}
          opsiPetugas={opsiPetugas}
          opsiNamaPU={opsiNamaPU}
          jumlahTanpaPU={jumlahTanpaPU}
          opsiNamaPG={opsiNamaPG}
          jumlahTanpaPG={jumlahTanpaPG}
          onHapusSemuaPilihan={() => handleHapusSemuaPilihan(false)}
          onEksporExcel={async () => {
            if (dataTersaringTerurut.length === 0) {
              showToast('Tidak ada data berkas untuk diekspor');
              return;
            }
            try {
              const count = await eksporKeExcelOpname(dataTersaringTerurut, bolehLihatKet);
              showToast(
                `Berhasil mengekspor ${count.toLocaleString('id-ID')} berkas ke format Excel OPNAME (.xlsx).`
              );
            } catch {
              showToast('Gagal mengekspor data ke file Excel.');
            }
          }}
          onKataKunciChange={(val) => {
            setKataKunci(val);
            setHalamanTabel(1);
          }}
          onStatusChange={(val) => {
            setStatusFilter(val);
            if (val !== 'ALL') {
              setKartuKpiAktif(null);
              setIrisanDonatAktif(null);
            }
            setHalamanTabel(1);
          }}
          onKecamatanChange={(val) => {
            setKecamatan(val);
            setDesaFilter('ALL');
            setHalamanTabel(1);
          }}
          onDesaChange={(val) => {
            setDesaFilter(val);
            setHalamanTabel(1);
          }}
          onPermohonanChange={(val) => {
            setPermohonan(val);
            setHalamanTabel(1);
          }}
          onPetugasChange={(val) => {
            setPetugas(val);
            setHalamanTabel(1);
          }}
          onNamaPUChange={(val) => {
            setNamaPUFilter(val);
            setHalamanTabel(1);
          }}
          onNamaPGChange={(val) => {
            setNamaPGFilter(val);
            setHalamanTabel(1);
          }}
          onVerifikasiKorsubChange={(val) => {
            setVerifikasiKorsubFilter(val);
            setHalamanTabel(1);
          }}
          onKondisiKhususChange={(val) => {
            setKondisiKhusus(val);
            setHalamanTabel(1);
          }}
          onUbahUrutan={(val) => {
            setModeUrutPantau(val);
            setHalamanTabel(1);
          }}
          onPeriodeBulanChange={(dari, sampai) => {
            const [nDari, nSampai] = normalisasiRentangBulan(dari, sampai);
            const tertukar = Boolean(dari && sampai && dari > sampai);
            setPeriodeBulanDari(nDari);
            setPeriodeBulanSampai(nSampai);
            setBulanPosisiFilter(null);
            setHalamanTabel(1);
            if (tertukar) {
              showToast(
                `Rentang periode disesuaikan: ${formatRentangBulanTeks(nDari, nSampai)}`
              );
            }
          }}
          onUbahHalaman={(delta) => setHalamanTabel((p) => p + delta)}
          onBukaRincian={bukaRincianBerkas}
        />
      </div>

      <KpiListModal
        kpiModalKunci={kpiModalKunci}
        kpiModalSubFilter={kpiModalSubFilter}
        kpiModalCari={kpiModalCari}
        kpiModalHalaman={kpiModalHalaman}
        daftarBerkas={daftarBerkas}
        bolehLihatKet={bolehLihatKet}
        onTutup={() => setKpiModalKunci(null)}
        onSetSubFilter={(sub) => {
          setKpiModalSubFilter(sub);
          setKpiModalHalaman(1);
        }}
        onCariChange={(val) => {
          setKpiModalCari(val);
          setKpiModalHalaman(1);
        }}
        onUbahHalaman={(delta) => setKpiModalHalaman((p) => p + delta)}
        onTerapkanKeTabel={handleTerapkanKpiModalKeTabel}
        onBukaRincian={bukaRincianBerkas}
      />

      <BerkasDetailDrawer
        berkas={drawerBerkasId ? drawerBerkasDetail : null}
        daftarBerkas={daftarBerkas}
        peran={peran}
        bolehLihatKet={bolehLihatKet}
        tampilanKolom={tampilanKolom}
        tabelPemetaanStatus={tabelPemetaanStatus}
        onTutup={tutupRincianBerkas}
        onEditDariDrawer={(id) => navigateTo('kelola', `edit=${encodeURIComponent(id)}`)}
        onPilihBerkasLain={bukaRincianBerkas}
      />
    </>
  );
}

export default function PantauPageClient({
  apiBase = '/api/pantau',
}: {
  apiBase?: string;
}) {
  return (
    <Suspense
      fallback={
        <div className="bg-white dark:bg-[#10172A] dark:border dark:border-slate-700/60 rounded-[20px] p-8 shadow-card text-sm text-slate-500 dark:text-slate-400">
          Memuat data Pantau Berkas...
        </div>
      }
    >
      <PantauContent apiBase={apiBase} />
    </Suspense>
  );
}
