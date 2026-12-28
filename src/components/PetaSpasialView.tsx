'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';
import PeriodeBulanFilter from '@/components/PeriodeBulanFilter';
import { PinRowButton } from '@/components/PinControls';
import { useTheme } from '@/components/ThemeProvider';
import { STATUS_STANDAR_LIST } from '@/data/constants';
import {
  adalahTanggalISOValid,
  cocokRentangBulan,
  formatLabelStatus,
  formatPersen,
  gayaLencanaStatus,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import { usePinDaftar } from '@/lib/pin-store';
import {
  ESRI_ATTRIBUTION,
  hitungTileSatelit,
  pilihZoomTile,
} from '@/lib/satellite-tiles';
import {
  ambilNilaiMetrik,
  bangunAgregasiSpasial,
  getMetrikPetaConfig,
  hitungSkalaChoropleth,
  METRIK_PETA_LIST,
} from '@/lib/spatial-engine';
import type {
  AgregasiWilayahSpasial,
  BerkasRecord,
  FiturDesaMeta,
  LevelPeta,
  MetrikPeta,
} from '@/types/simon';

export interface KecamatanGeoMeta {
  id: string;
  kecamatan: string;
  jumlahDesa: number;
}

export interface JombangSpatialDataset {
  desaCollection: FeatureCollection<Geometry, FiturDesaMeta>;
  kecCollection: FeatureCollection<Geometry, KecamatanGeoMeta>;
  kecMesh: MultiLineString;
}

interface PetaSpasialViewProps {
  daftarBerkas: BerkasRecord[];
  dataset: JombangSpatialDataset;
  initialKecamatan?: string;
  initialDesaKey?: string;
  initialMetrik?: MetrikPeta;
  onLihatBerkasWilayah: (kecamatan: string, desa?: string, extra?: { pu?: string; pg?: string; status?: string }) => void;
  onLihatBerkasQuery: (query: string) => void;
  onToast: (msg: string) => void;
}

const VIEW_W = 900;
const VIEW_H = 720;

interface ViewBoxTransform {
  x: number;
  y: number;
  k: number;
}

interface SafariGestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

const DEFAULT_VIEW: ViewBoxTransform = { x: 0, y: 0, k: 1 };
const HINT_STORAGE_KEY = 'simon_peta_hint_seen';

function subscribeCoarsePointer(callback: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(pointer: coarse)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getCoarsePointerSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

function getCoarsePointerServerSnapshot() {
  return false;
}

function subscribeHintSeen(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function getHintSeenSnapshot() {
  if (typeof window === 'undefined') return true;
  try {
    return window.sessionStorage.getItem(HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getHintSeenServerSnapshot() {
  return true;
}

function clampView(v: ViewBoxTransform): ViewBoxTransform {
  const k = Math.max(1, Math.min(8, v.k));
  const minX = VIEW_W - VIEW_W * k;
  const minY = VIEW_H - VIEW_H * k;
  const pad = 40;
  return {
    k,
    x: Math.max(minX - pad, Math.min(pad, v.x)),
    y: Math.max(minY - pad, Math.min(pad, v.y)),
  };
}

function titleCaseWilayah(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function PetaSpasialView({
  daftarBerkas,
  dataset,
  initialKecamatan = 'ALL',
  initialDesaKey = '',
  initialMetrik = 'total',
  onLihatBerkasWilayah,
  onLihatBerkasQuery,
  onToast,
}: PetaSpasialViewProps) {
  const { isDark } = useTheme();
  const mapCardRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'idle' | 'pan' | 'pinch';
    moved: boolean;
    capturedIds: Set<number>;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    startDist: number;
    startView: ViewBoxTransform;
    startMid: [number, number];
  }>({
    mode: 'idle',
    moved: false,
    capturedIds: new Set(),
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    startDist: 1,
    startView: DEFAULT_VIEW,
    startMid: [VIEW_W / 2, VIEW_H / 2],
  });
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastTouchDoubleTapRef = useRef<number>(0);
  const movedResetTimerRef = useRef<number | null>(null);
  const wheelAccRef = useRef<{
    factor: number;
    px: number;
    py: number;
    rafId: number;
  }>({
    factor: 1,
    px: VIEW_W / 2,
    py: VIEW_H / 2,
    rafId: 0,
  });

  const isCoarsePointer = useSyncExternalStore(
    subscribeCoarsePointer,
    getCoarsePointerSnapshot,
    getCoarsePointerServerSnapshot
  );
  const hintSeenInSession = useSyncExternalStore(
    subscribeHintSeen,
    getHintSeenSnapshot,
    getHintSeenServerSnapshot
  );
  const [hintDismissed, setHintDismissed] = useState(false);
  const showGestureHint = !hintSeenInSession && !hintDismissed;

  const markGestureInteracted = useCallback(() => {
    setHintDismissed((prev) => {
      if (prev) return prev;
      try {
        window.sessionStorage.setItem(HINT_STORAGE_KEY, '1');
      } catch {
        // abaikan jika sessionStorage dibatasi
      }
      return true;
    });
  }, []);

  const pinDesa = usePinDaftar('rekap_desa');
  const pinKec = usePinDaftar('rekap_kecamatan');

  // Kontrol utama peta
  const [metrik, setMetrik] = useState<MetrikPeta>(initialMetrik);
  const [level, setLevel] = useState<LevelPeta>('DESA');
  const [basemap, setBasemap] = useState<'polos' | 'satelit'>('polos');
  const onSat = basemap === 'satelit';
  const [tileErrorCount, setTileErrorCount] = useState<number>(0);
  const [svgPxPerUnit, setSvgPxPerUnit] = useState<number>(1);
  const [kecFilter, setKecFilter] = useState<string>(initialKecamatan || 'ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [puFilter, setPuFilter] = useState<string>('ALL');
  const [pgFilter, setPgFilter] = useState<string>('ALL');
  const [periodeDari, setPeriodeDari] = useState<string>('');
  const [periodeSampai, setPeriodeSampai] = useState<string>('');
  const [cariWilayah, setCariWilayah] = useState<string>('');
  const [cariOpen, setCariOpen] = useState<boolean>(false);

  // Interaksi kanvas & inspector
  const [selectedKey, setSelectedKey] = useState<string | null>(initialDesaKey || null);
  const [selectedLevel, setSelectedLevel] = useState<LevelPeta>('DESA');
  const [activeBinIndex, setActiveBinIndex] = useState<number | null>(null);
  const [panelTab, setPanelTab] = useState<'PERINGKAT' | 'ANOMALI'>('PERINGKAT');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoverInfo, setHoverInfo] = useState<{
    key: string;
    label: string;
    kecamatan: string;
    isHutan?: boolean;
    agg?: AgregasiWilayahSpasial;
    left: number;
    top: number;
    flipUp: boolean;
  } | null>(null);

  // Prekomputasi geometri proyeksi D3 (sekali per dataset -> 60fps saat ganti metrik/filter)
  const projected = useMemo(() => {
    const projection = geoMercator().fitExtent(
      [
        [24, 20],
        [VIEW_W - 24, VIEW_H - 78],
      ],
      dataset.desaCollection
    );
    const pathGen = geoPath(projection);

    const desaMetaList: FiturDesaMeta[] = [];
    const desaPaths: {
      meta: FiturDesaMeta;
      d: string;
      centroid: [number, number];
      bounds: [[number, number], [number, number]];
    }[] = [];

    for (const feat of dataset.desaCollection.features as Feature<Geometry, FiturDesaMeta>[]) {
      const d = pathGen(feat) || '';
      if (!d) continue;
      desaMetaList.push(feat.properties);
      desaPaths.push({
        meta: feat.properties,
        d,
        centroid: pathGen.centroid(feat),
        bounds: pathGen.bounds(feat),
      });
    }

    const kecPaths: {
      meta: KecamatanGeoMeta;
      d: string;
      centroid: [number, number];
      bounds: [[number, number], [number, number]];
    }[] = [];

    for (const feat of dataset.kecCollection.features as Feature<Geometry, KecamatanGeoMeta>[]) {
      const d = pathGen(feat) || '';
      if (!d) continue;
      kecPaths.push({
        meta: feat.properties,
        d,
        centroid: pathGen.centroid(feat),
        bounds: pathGen.bounds(feat),
      });
    }

    const kecMeshD = pathGen(dataset.kecMesh) || '';
    const kecBoundsMap = new Map(kecPaths.map((k) => [k.meta.kecamatan, k.bounds]));
    const desaBoundsMap = new Map(desaPaths.map((d) => [d.meta.key, d.bounds]));

    return {
      desaMetaList,
      desaPaths,
      kecPaths,
      kecMeshD,
      kecBoundsMap,
      desaBoundsMap,
      projScale: projection.scale(),
      projTranslate: projection.translate() as [number, number],
    };
  }, [dataset]);

  const computeBoundsView = useCallback(
    (bounds: [[number, number], [number, number]] | undefined, maxScale = 4.6): ViewBoxTransform => {
      if (!bounds) return DEFAULT_VIEW;
      const [[x0, y0], [x1, y1]] = bounds;
      const dx = Math.max(12, x1 - x0);
      const dy = Math.max(12, y1 - y0);
      const scale = Math.max(1.2, Math.min(maxScale, 0.72 / Math.max(dx / VIEW_W, dy / VIEW_H)));
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      return clampView({
        k: scale,
        x: VIEW_W / 2 - cx * scale,
        y: VIEW_H / 2 - cy * scale,
      });
    },
    []
  );

  const [view, setView] = useState<ViewBoxTransform>(() => {
    if (initialDesaKey && projected.desaBoundsMap.has(initialDesaKey)) {
      return computeBoundsView(projected.desaBoundsMap.get(initialDesaKey), 4.2);
    }
    if (
      initialKecamatan &&
      initialKecamatan !== 'ALL' &&
      projected.kecBoundsMap.has(initialKecamatan)
    ) {
      return computeBoundsView(projected.kecBoundsMap.get(initialKecamatan), 3.4);
    }
    return DEFAULT_VIEW;
  });

  const viewRef = useRef<ViewBoxTransform>(DEFAULT_VIEW);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const updateView = useCallback(
    (updater: ViewBoxTransform | ((prev: ViewBoxTransform) => ViewBoxTransform)) => {
      setView((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        viewRef.current = next;
        return next;
      });
    },
    []
  );

  const focusOnBounds = useCallback(
    (bounds: [[number, number], [number, number]] | undefined, maxScale = 4.6) => {
      updateView(computeBoundsView(bounds, maxScale));
    },
    [computeBoundsView, updateView]
  );

  // Pantau status Fullscreen
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Pantau ukuran SVG untuk pemilihan level zoom tile satelit yang tajam
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      const width = entry?.contentRect.width ?? svg.getBoundingClientRect().width;
      const height = entry?.contentRect.height ?? svg.getBoundingClientRect().height;
      if (width <= 0 || height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxPerUnit = Math.min(width / VIEW_W, height / VIEW_H) * dpr;
      setSvgPxPerUnit((prev) => (Math.abs(prev - pxPerUnit) > 0.01 ? pxPerUnit : prev));
    });
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  // Hitung tile citra satelit Esri World Imagery (hanya aktif saat mode Satelit)
  const baseTiles = useMemo(() => {
    if (!onSat) return [];
    const zBase = pilihZoomTile(projected.projScale, svgPxPerUnit, 9, 13);
    const mgX = VIEW_W * 0.1;
    const mgY = VIEW_H * 0.1;
    return hitungTileSatelit({
      projScale: projected.projScale,
      projTranslate: projected.projTranslate,
      z: zBase,
      minX: -mgX,
      minY: -mgY,
      maxX: VIEW_W + mgX,
      maxY: VIEW_H + mgY,
      maxTiles: 48,
    });
  }, [onSat, projected, svgPxPerUnit]);

  const detailTiles = useMemo(() => {
    if (!onSat) return [];
    const zBase = pilihZoomTile(projected.projScale, svgPxPerUnit, 9, 13);
    const zDetail = pilihZoomTile(projected.projScale, svgPxPerUnit * view.k, 9, 18);
    if (zDetail <= zBase) return [];
    const mgX = VIEW_W * 0.15;
    const mgY = VIEW_H * 0.15;
    return hitungTileSatelit({
      projScale: projected.projScale,
      projTranslate: projected.projTranslate,
      z: zDetail,
      minX: (-mgX - view.x) / view.k,
      minY: (-mgY - view.y) / view.k,
      maxX: (VIEW_W + mgX - view.x) / view.k,
      maxY: (VIEW_H + mgY - view.y) / view.k,
      maxTiles: 80,
    });
  }, [onSat, projected, svgPxPerUnit, view.x, view.y, view.k]);

  const tileSeam = 0.6 / (view.k * Math.max(svgPxPerUnit, 0.1));

  // Opsi filter dropdown dari seluruh berkas
  const { opsiKecamatan, opsiPU, opsiPG, tahunTersedia } = useMemo(() => {
    const kecSet = new Set<string>(projected.kecPaths.map((k) => k.meta.kecamatan));
    const puMap = new Map<string, number>();
    const pgMap = new Map<string, number>();
    const thnSet = new Set<number>();

    for (const b of daftarBerkas) {
      const pu = normalisasiNamaTeks(b.namaPU || '');
      if (pu) puMap.set(pu, (puMap.get(pu) || 0) + 1);
      const pg = normalisasiNamaTeks(b.namaPG || '');
      if (pg) pgMap.set(pg, (pgMap.get(pg) || 0) + 1);
      if (adalahTanggalISOValid(b.tanggalPosisiISO)) {
        thnSet.add(Number(b.tanggalPosisiISO.slice(0, 4)));
      }
    }

    return {
      opsiKecamatan: Array.from(kecSet).sort((a, b) => a.localeCompare(b, 'id')),
      opsiPU: Array.from(puMap.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id')),
      opsiPG: Array.from(pgMap.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id')),
      tahunTersedia: Array.from(thnSet).sort((a, b) => a - b),
    };
  }, [daftarBerkas, projected.kecPaths]);

  // Saring berkas berdasarkan filter non-spasial (+ kecamatan bila dipilih)
  const berkasTersaring = useMemo(() => {
    if (
      statusFilter === 'ALL' &&
      puFilter === 'ALL' &&
      pgFilter === 'ALL' &&
      !periodeDari &&
      !periodeSampai
    ) {
      return daftarBerkas;
    }

    return daftarBerkas.filter((b) => {
      if (statusFilter !== 'ALL' && b.statusStandar !== statusFilter) return false;
      if (puFilter !== 'ALL' && normalisasiNamaTeks(b.namaPU || '') !== puFilter) return false;
      if (pgFilter !== 'ALL' && normalisasiNamaTeks(b.namaPG || '') !== pgFilter) return false;
      if (!cocokRentangBulan(b.tanggalPosisiISO, periodeDari, periodeSampai)) return false;
      return true;
    });
  }, [daftarBerkas, statusFilter, puFilter, pgFilter, periodeDari, periodeSampai]);

  // Agregasi spasial penuh (dengan rekonsiliasi 100%)
  const ringkasan = useMemo(
    () => bangunAgregasiSpasial(berkasTersaring, projected.desaMetaList),
    [berkasTersaring, projected.desaMetaList]
  );

  // Hitung skala warna choropleth sesuai level & metrik aktif
  const metrikCfg = useMemo(() => getMetrikPetaConfig(metrik), [metrik]);

  const itemUntukSkala = useMemo(() => {
    if (level === 'KECAMATAN') return ringkasan.daftarKecamatan;
    if (kecFilter !== 'ALL') {
      return ringkasan.daftarDesa.filter((d) => d.kecamatan === kecFilter);
    }
    return ringkasan.daftarDesa;
  }, [level, kecFilter, ringkasan]);

  const skala = useMemo(
    () => hitungSkalaChoropleth(itemUntukSkala, metrik),
    [itemUntukSkala, metrik]
  );

  // Peringkat wilayah sesuai metrik aktif & filter kecamatan
  const daftarPeringkat = useMemo(() => {
    const sumber =
      level === 'KECAMATAN'
        ? ringkasan.daftarKecamatan
        : kecFilter !== 'ALL'
        ? ringkasan.daftarDesa.filter((d) => d.kecamatan === kecFilter)
        : ringkasan.daftarDesa;

    return [...sumber]
      .filter((item) => item.total > 0)
      .sort((a, b) => {
        const va = ambilNilaiMetrik(a, metrik);
        const vb = ambilNilaiMetrik(b, metrik);
        if (vb !== va) return vb - va;
        return b.total - a.total || a.desa.localeCompare(b.desa, 'id');
      });
  }, [level, kecFilter, ringkasan, metrik]);

  // Pencarian cepat autocomplete desa & kecamatan
  const hasilCariWilayah = useMemo(() => {
    const q = cariWilayah.trim().toLowerCase();
    if (!q) return [];
    const matchedKec = ringkasan.daftarKecamatan
      .filter((k) => k.kecamatan.toLowerCase().includes(q))
      .slice(0, 4)
      .map((k) => ({
        tipe: 'KECAMATAN' as const,
        key: k.kecamatan,
        judul: `Kec. ${titleCaseWilayah(k.kecamatan)}`,
        sub: `${k.jumlahDesa || 0} desa • ${k.total.toLocaleString('id-ID')} berkas`,
        kecamatan: k.kecamatan,
      }));
    const matchedDesa = ringkasan.daftarDesa
      .filter(
        (d) => d.desa.toLowerCase().includes(q) || d.kecamatan.toLowerCase().includes(q)
      )
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
      .map((d) => ({
        tipe: 'DESA' as const,
        key: d.key,
        judul: titleCaseWilayah(d.desa),
        sub: `Kec. ${titleCaseWilayah(d.kecamatan)} • ${d.total.toLocaleString('id-ID')} berkas`,
        kecamatan: d.kecamatan,
      }));
    return [...matchedKec, ...matchedDesa].slice(0, 10);
  }, [cariWilayah, ringkasan]);

  const selectedAgg = useMemo(() => {
    if (!selectedKey) return null;
    if (selectedLevel === 'KECAMATAN') {
      return ringkasan.perKecamatan.get(selectedKey) || null;
    }
    return ringkasan.perDesa.get(selectedKey) || null;
  }, [selectedKey, selectedLevel, ringkasan]);

  // Statistik KPI terfilter kecamatan (bila kecFilter aktif)
  const kpiTampil = useMemo(() => {
    if (kecFilter === 'ALL') {
      return {
        labelCakupan: 'Kab. Jombang',
        total: ringkasan.totalBerkas,
        terpetakan: ringkasan.totalTerpetakan,
        belumTerpetakan: ringkasan.totalBelumTerpetakan,
        desaAktif: ringkasan.desaBerberkas,
        totalDesa: ringkasan.totalDesaResmi,
      };
    }
    const kecAgg = ringkasan.perKecamatan.get(kecFilter);
    return {
      labelCakupan: `Kec. ${titleCaseWilayah(kecFilter)}`,
      total: kecAgg?.total || 0,
      terpetakan: kecAgg?.total || 0,
      belumTerpetakan: ringkasan.totalBelumTerpetakan,
      desaAktif: kecAgg?.desaBerberkas || 0,
      totalDesa: kecAgg?.jumlahDesa || 0,
    };
  }, [kecFilter, ringkasan]);

  const adaFilterAktif =
    kecFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    puFilter !== 'ALL' ||
    pgFilter !== 'ALL' ||
    Boolean(periodeDari) ||
    Boolean(periodeSampai) ||
    activeBinIndex !== null;

  const handleResetSemuaFilter = () => {
    setKecFilter('ALL');
    setStatusFilter('ALL');
    setPuFilter('ALL');
    setPgFilter('ALL');
    setPeriodeDari('');
    setPeriodeSampai('');
    setActiveBinIndex(null);
    setSelectedKey(null);
    updateView(DEFAULT_VIEW);
    onToast('Filter dan tampilan peta direset ke seluruh Kabupaten Jombang.');
  };

  const handlePilihKecamatanDropdown = (nextKec: string) => {
    setKecFilter(nextKec);
    setActiveBinIndex(null);
    if (nextKec === 'ALL') {
      setSelectedKey(null);
      updateView(DEFAULT_VIEW);
      return;
    }
    setSelectedKey(nextKec);
    setSelectedLevel('KECAMATAN');
    focusOnBounds(projected.kecBoundsMap.get(nextKec), 3.4);
  };

  // Konversi koordinat layar (clientX/Y) ke sistem koordinat viewBox SVG (preserveAspectRatio xMidYMid meet)
  const getSvgMetrics = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const s = Math.min(rect.width / VIEW_W, rect.height / VIEW_H);
    const offX = (rect.width - VIEW_W * s) / 2;
    const offY = (rect.height - VIEW_H * s) / 2;
    return { rect, s, offX, offY };
  }, []);

  const clientToView = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const m = getSvgMetrics();
      if (!m) return [VIEW_W / 2, VIEW_H / 2];
      return [
        (clientX - m.rect.left - m.offX) / m.s,
        (clientY - m.rect.top - m.offY) / m.s,
      ];
    },
    [getSvgMetrics]
  );

  // Satu fungsi zoom bersama untuk tombol +/−, wheel/touchpad, Safari gesture, dan klik/ketuk ganda
  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      if (!Number.isFinite(factor) || factor <= 0) return;
      updateView((prev) => {
        const nextK = Math.max(1, Math.min(8, prev.k * factor));
        const ratio = nextK / prev.k;
        return clampView({
          k: nextK,
          x: px - (px - prev.x) * ratio,
          y: py - (py - prev.y) * ratio,
        });
      });
    },
    [updateView]
  );

  const zoomBy = useCallback(
    (factor: number) => {
      zoomAt(factor, VIEW_W / 2, VIEW_H / 2);
      markGestureInteracted();
    },
    [zoomAt, markGestureInteracted]
  );

  // Wheel non-pasif (mencegah scroll halaman & zoom browser saat pinch touchpad) + Safari gesturestart/change/end
  useEffect(() => {
    const card = mapCardRef.current;
    if (!card) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      markGestureInteracted();

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= VIEW_H;

      const factor = e.ctrlKey
        ? Math.exp(-dy * 0.01)
        : Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.0022);

      const [px, py] = clientToView(e.clientX, e.clientY);
      const acc = wheelAccRef.current;
      acc.factor *= factor;
      acc.px = px;
      acc.py = py;

      if (!acc.rafId) {
        acc.rafId = window.requestAnimationFrame(() => {
          const current = wheelAccRef.current;
          const pendingFactor = current.factor;
          const anchorX = current.px;
          const anchorY = current.py;
          current.factor = 1;
          current.rafId = 0;
          if (Math.abs(pendingFactor - 1) > 1e-4) {
            zoomAt(pendingFactor, anchorX, anchorY);
          }
        });
      }
    };

    let lastSafariScale = 1;
    const onGestureStart = (ev: Event) => {
      ev.preventDefault();
      lastSafariScale = 1;
      markGestureInteracted();
    };
    const onGestureChange = (ev: Event) => {
      ev.preventDefault();
      const ge = ev as SafariGestureEvent;
      if (lastSafariScale > 0 && ge.scale > 0) {
        const hasPoint =
          Number.isFinite(ge.clientX) &&
          Number.isFinite(ge.clientY) &&
          (ge.clientX !== 0 || ge.clientY !== 0);
        const [px, py] = hasPoint
          ? clientToView(ge.clientX, ge.clientY)
          : [VIEW_W / 2, VIEW_H / 2];
        zoomAt(ge.scale / lastSafariScale, px, py);
        lastSafariScale = ge.scale;
      }
    };
    const onGestureEnd = (ev: Event) => {
      ev.preventDefault();
      lastSafariScale = 1;
    };

    card.addEventListener('wheel', onWheel, { passive: false });
    card.addEventListener('gesturestart', onGestureStart, { passive: false });
    card.addEventListener('gesturechange', onGestureChange, { passive: false });
    card.addEventListener('gestureend', onGestureEnd, { passive: false });

    const acc = wheelAccRef.current;
    return () => {
      card.removeEventListener('wheel', onWheel);
      card.removeEventListener('gesturestart', onGestureStart);
      card.removeEventListener('gesturechange', onGestureChange);
      card.removeEventListener('gestureend', onGestureEnd);
      if (acc.rafId) {
        window.cancelAnimationFrame(acc.rafId);
        acc.rafId = 0;
        acc.factor = 1;
      }
      if (movedResetTimerRef.current !== null) {
        window.clearTimeout(movedResetTimerRef.current);
        movedResetTimerRef.current = null;
      }
    };
  }, [clientToView, zoomAt, markGestureInteracted]);

  const captureSvgPointer = (pointerId: number) => {
    const svg = svgRef.current;
    if (!svg || gestureRef.current.capturedIds.has(pointerId)) return;
    try {
      svg.setPointerCapture(pointerId);
      gestureRef.current.capturedIds.add(pointerId);
    } catch {
      // abaikan jika pointer sudah tidak aktif
    }
  };

  const releaseSvgPointer = (pointerId: number) => {
    const svg = svgRef.current;
    gestureRef.current.capturedIds.delete(pointerId);
    if (!svg) return;
    try {
      if (svg.hasPointerCapture(pointerId)) {
        svg.releasePointerCapture(pointerId);
      }
    } catch {
      // abaikan
    }
  };

  const startPinchFromPointers = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return;
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const midClientX = (pts[0].x + pts[1].x) / 2;
    const midClientY = (pts[0].y + pts[1].y) / 2;
    gestureRef.current.mode = 'pinch';
    gestureRef.current.moved = true;
    gestureRef.current.startDist = Math.max(dist, 1);
    gestureRef.current.startView = viewRef.current;
    gestureRef.current.startMid = clientToView(midClientX, midClientY);
    setHoverInfo(null);
    markGestureInteracted();
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (movedResetTimerRef.current !== null) {
      window.clearTimeout(movedResetTimerRef.current);
      movedResetTimerRef.current = null;
    }

    if (e.pointerType !== 'mouse') {
      setHoverInfo(null);
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      gestureRef.current.mode = 'pan';
      gestureRef.current.moved = false;
      gestureRef.current.startClientX = e.clientX;
      gestureRef.current.startClientY = e.clientY;
      gestureRef.current.originX = viewRef.current.x;
      gestureRef.current.originY = viewRef.current.y;
    } else if (pointersRef.current.size === 2) {
      // Tangkap kedua pointer saat masuk mode cubit agar gestur tetap mulus meski keluar batas SVG
      for (const pid of pointersRef.current.keys()) {
        captureSvgPointer(pid);
      }
      startPinchFromPointers();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
    if (g.mode === 'pan') {
      const m = getSvgMetrics();
      if (!m) return;
      const dxScreen = e.clientX - g.startClientX;
      const dyScreen = e.clientY - g.startClientY;
      if (!g.moved && Math.hypot(dxScreen, dyScreen) > 4) {
        g.moved = true;
        captureSvgPointer(e.pointerId);
        setHoverInfo(null);
        markGestureInteracted();
      }
      if (!g.moved) return;
      updateView((prev) =>
        clampView({
          k: prev.k,
          x: g.originX + dxScreen / m.s,
          y: g.originY + dyScreen / m.s,
        })
      );
    } else if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midClientX = (pts[0].x + pts[1].x) / 2;
      const midClientY = (pts[0].y + pts[1].y) / 2;
      const [mx, my] = clientToView(midClientX, midClientY);
      const nextK = Math.max(1, Math.min(8, g.startView.k * (dist / g.startDist)));
      const ratio = nextK / g.startView.k;
      updateView(
        clampView({
          k: nextK,
          x: mx - (g.startMid[0] - g.startView.x) * ratio,
          y: my - (g.startMid[1] - g.startView.y) * ratio,
        })
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.delete(e.pointerId);
    releaseSvgPointer(e.pointerId);

    const remainingCount = pointersRef.current.size;
    if (remainingCount >= 2) {
      startPinchFromPointers();
      return;
    }

    if (remainingCount === 1) {
      // Transisi mulus dari cubit 2 jari ke geser 1 jari tanpa lompatan
      const rem = Array.from(pointersRef.current.values())[0];
      gestureRef.current.mode = 'pan';
      gestureRef.current.moved = true;
      gestureRef.current.startClientX = rem.x;
      gestureRef.current.startClientY = rem.y;
      gestureRef.current.originX = viewRef.current.x;
      gestureRef.current.originY = viewRef.current.y;
      return;
    }

    // Tidak ada pointer tersisa
    const wasMoved = gestureRef.current.moved;
    gestureRef.current.mode = 'idle';

    if (e.type === 'pointerup' && !wasMoved && e.pointerType !== 'mouse') {
      const now = performance.now();
      const prevTap = lastTapRef.current;
      if (
        prevTap &&
        now - prevTap.time < 300 &&
        Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 24
      ) {
        const [px, py] = clientToView(e.clientX, e.clientY);
        zoomAt(2, px, py);
        lastTapRef.current = null;
        lastTouchDoubleTapRef.current = now;
        markGestureInteracted();
      } else {
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }
    } else if (wasMoved) {
      lastTapRef.current = null;
      // Tahan flag moved selama 60ms agar klik sintetis pasca-drag tidak memilih desa, lalu reset
      movedResetTimerRef.current = window.setTimeout(() => {
        if (pointersRef.current.size === 0) {
          gestureRef.current.moved = false;
        }
        movedResetTimerRef.current = null;
      }, 60);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (performance.now() - lastTouchDoubleTapRef.current < 400) return;
    const [px, py] = clientToView(e.clientX, e.clientY);
    zoomAt(2, px, py);
    markGestureInteracted();
  };

  const handleToggleFullscreen = async () => {
    const el = mapCardRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      onToast('Mode layar penuh tidak didukung pada browser ini.');
    }
  };

  // Ekspor peta SVG (beserta citra satelit bila aktif) ke gambar PNG resolusi tinggi
  const handleExportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(VIEW_W * 2));
      clone.setAttribute('height', String(VIEW_H * 2));

      if (onSat) {
        clone.querySelectorAll('image').forEach((n) => n.remove());
      } else {
        const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        bgRect.setAttribute('width', String(VIEW_W));
        bgRect.setAttribute('height', String(VIEW_H));
        bgRect.setAttribute('fill', isDark ? '#0B1226' : '#F8FAFD');
        clone.insertBefore(bgRect, clone.firstChild);
      }

      const tilesToDraw = onSat ? [...baseTiles, ...detailTiles] : [];
      const currentView = viewRef.current;

      const xml = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = async () => {
        try {
          const canvas = document.createElement('canvas');
          const headerH = 96;
          const footerH = 74;
          canvas.width = VIEW_W * 2;
          canvas.height = VIEW_H * 2 + headerH + footerH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            return;
          }
          ctx.fillStyle = isDark ? '#0B1226' : '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Header judul laporan
          ctx.fillStyle = isDark ? '#F8FAFC' : '#0A2547';
          ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            `Peta Spasial SIMON SPP — ${metrikCfg.label} (${kpiTampil.labelCakupan})`,
            42,
            50
          );
          ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
          ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(
            `ATR/BPN Kab. Jombang • ${kpiTampil.terpetakan.toLocaleString('id-ID')} berkas terpetakan di ${kpiTampil.desaAktif}/${kpiTampil.totalDesa} desa`,
            42,
            82
          );

          let failedTileCount = 0;
          if (onSat) {
            ctx.fillStyle = '#0B1226';
            ctx.fillRect(0, headerH, VIEW_W * 2, VIEW_H * 2);

            const loadTile = (tileUrl: string) =>
              new Promise<HTMLImageElement>((resolve, reject) => {
                const tileImg = new Image();
                tileImg.crossOrigin = 'anonymous';
                const timer = window.setTimeout(() => {
                  tileImg.onload = null;
                  tileImg.onerror = null;
                  reject(new Error('Tile timeout'));
                }, 8000);
                tileImg.onload = () => {
                  window.clearTimeout(timer);
                  resolve(tileImg);
                };
                tileImg.onerror = () => {
                  window.clearTimeout(timer);
                  reject(new Error('Tile load error'));
                };
                tileImg.src = tileUrl;
              });

            const results = await Promise.allSettled(
              tilesToDraw.map((t) => loadTile(t.url))
            );

            ctx.save();
            ctx.beginPath();
            ctx.rect(0, headerH, VIEW_W * 2, VIEW_H * 2);
            ctx.clip();

            results.forEach((res, idx) => {
              if (res.status !== 'fulfilled') {
                failedTileCount += 1;
                return;
              }
              const t = tilesToDraw[idx];
              const dx = (currentView.x + t.x * currentView.k) * 2;
              const dy = headerH + (currentView.y + t.y * currentView.k) * 2;
              const dSize = t.size * currentView.k * 2 + 1;
              ctx.drawImage(res.value, dx, dy, dSize, dSize);
            });

            ctx.restore();
          }

          ctx.drawImage(img, 0, headerH, VIEW_W * 2, VIEW_H * 2);

          // Footer legenda atau atribusi satelit
          const legendY = VIEW_H * 2 + headerH + 24;
          if (onSat) {
            ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
            ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
            ctx.fillText(`Mode citra satelit • ${ESRI_ATTRIBUTION}`, 42, legendY + 19);
          } else {
            let lx = 42;
            const drawSwatch = (color: string, text: string) => {
              ctx.fillStyle = color;
              ctx.fillRect(lx, legendY, 24, 24);
              ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.2)';
              ctx.strokeRect(lx, legendY, 24, 24);
              ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
              ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
              ctx.fillText(text, lx + 32, legendY + 19);
              lx += 32 + ctx.measureText(text).width + 26;
            };
            drawSwatch(isDark ? skala.zeroColorDark : skala.zeroColorLight, '0');
            for (const b of skala.bins) {
              drawSwatch(isDark ? b.colorDark : b.colorLight, b.label);
            }
          }

          const link = document.createElement('a');
          const dateTag = new Date().toISOString().slice(0, 10);
          link.download = `Peta_Spasial_SIMON_${metrik}_${dateTag}.png`;
          link.href = canvas.toDataURL('image/png');
          link.click();
          URL.revokeObjectURL(url);
          onToast(
            failedTileCount > 0
              ? 'Gambar peta diunduh (sebagian citra gagal dimuat).'
              : 'Gambar peta PNG berhasil diunduh.'
          );
        } catch {
          URL.revokeObjectURL(url);
          onToast('Gagal mengekspor gambar peta.');
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        onToast('Gagal mengekspor gambar peta.');
      };
      img.src = url;
    } catch {
      onToast('Gagal mengekspor gambar peta.');
    }
  };

  const getFillForAgg = (agg: AgregasiWilayahSpasial | undefined): { fill: string; bin: number } => {
    const bin = skala.classify(agg);
    if (bin < 0) {
      return {
        fill: isDark ? skala.zeroColorDark : skala.zeroColorLight,
        bin: -1,
      };
    }
    const b = skala.bins[bin];
    return {
      fill: isDark ? b.colorDark : b.colorLight,
      bin,
    };
  };

  const formatMetricValue = (agg: AgregasiWilayahSpasial | undefined): string => {
    if (!agg) return '0';
    if (metrik === 'persenTuntas') {
      return agg.total > 0 ? `${agg.persenTuntas}%` : '—';
    }
    return ambilNilaiMetrik(agg, metrik).toLocaleString('id-ID');
  };

  const tampilLabelDesa = level === 'DESA' && (view.k >= 2.4 || kecFilter !== 'ALL');
  const labelDark = isDark || onSat;

  const updateHoverPos = (
    e: React.MouseEvent,
    payload: {
      key: string;
      label: string;
      kecamatan: string;
      isHutan?: boolean;
      agg?: AgregasiWilayahSpasial;
    }
  ) => {
    if (gestureRef.current.mode !== 'idle' && gestureRef.current.moved) return;
    const container = mapCardRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;
    setHoverInfo({
      ...payload,
      left: Math.min(Math.max(12, rawX + 14), Math.max(12, rect.width - 240)),
      top: Math.max(12, rawY - 12),
      flipUp: rawY > rect.height - 160,
    });
  };

  return (
    <div id="view-peta" className="space-y-4 sm:space-y-5 pb-4">
      {/* HEADER & RINGKASAN EKSEKUTIF */}
      <section className="bg-white dark:bg-[#10172A] rounded-[22px] p-4 sm:p-5 shadow-card border border-slate-200/70 dark:border-slate-700/60 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[19px] sm:text-[22px] font-extrabold text-slate-900 dark:text-white tracking-tight">
                Peta Spasial Sebaran Berkas
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 border border-blue-100 dark:border-blue-400/30">
                Kab. Jombang · 21 Kec · {ringkasan.totalDesaResmi} Desa
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-1">
              {metrikCfg.deskripsi} Klik desa pada peta untuk rincian berkas dan drill-down langsung ke Pantau Berkas.
            </p>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            {/* Toggle Level: Per Desa vs Per Kecamatan */}
            <div
              role="group"
              aria-label="Level agregasi peta"
              className="inline-flex p-1 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60"
            >
              {(['DESA', 'KECAMATAN'] as const).map((lv) => {
                const aktif = level === lv;
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => {
                      setLevel(lv);
                      setActiveBinIndex(null);
                      if (lv === 'KECAMATAN') {
                        if (selectedLevel === 'DESA') setSelectedKey(null);
                        if (kecFilter === 'ALL') updateView(DEFAULT_VIEW);
                      }
                    }}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-smooth ${
                      aktif
                        ? 'bg-white dark:bg-[#1E2B48] text-brand-blue dark:text-sky-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lv === 'DESA' ? 'Per Desa (306)' : 'Per Kecamatan (21)'}
                  </button>
                );
              })}
            </div>

            <button
              id="btn-peta-unduh-png"
              type="button"
              onClick={handleExportPng}
              className="h-9 px-3 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-smooth"
              title="Unduh gambar peta PNG resolusi tinggi"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
              </svg>
              <span>Unduh PNG</span>
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="h-9 px-3 rounded-xl bg-[#F4F7FB] dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-smooth"
              title="Tampilkan peta layar penuh"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={
                    isFullscreen
                      ? 'M9 9H5V5m10 4h4V5M9 15H5v4m10-4h4v4'
                      : 'M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4'
                  }
                />
              </svg>
              <span className="hidden sm:inline">{isFullscreen ? 'Keluar' : 'Layar Penuh'}</span>
            </button>
          </div>
        </div>

        {/* Kartu Ringkasan KPI Rekonsiliasi */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="rounded-2xl px-3.5 py-2.5 bg-[#F7F9FC] dark:bg-[#141D33] border border-slate-200/70 dark:border-slate-700/50">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Total Berkas ({kpiTampil.labelCakupan})
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {kpiTampil.total.toLocaleString('id-ID')}
            </p>
          </div>

          <div className="rounded-2xl px-3.5 py-2.5 bg-[#F7F9FC] dark:bg-[#141D33] border border-slate-200/70 dark:border-slate-700/50">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Terpetakan ke Poligon
            </p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <p className="text-lg sm:text-xl font-extrabold text-brand-blue dark:text-sky-300 tabular-nums">
                {kpiTampil.terpetakan.toLocaleString('id-ID')}
              </p>
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatPersen(ringkasan.totalTerpetakan, ringkasan.totalBerkas)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl px-3.5 py-2.5 bg-[#F7F9FC] dark:bg-[#141D33] border border-slate-200/70 dark:border-slate-700/50">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Desa Memiliki Berkas
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {kpiTampil.desaAktif.toLocaleString('id-ID')}
              <span className="text-xs font-semibold text-slate-400">
                {' '}
                / {kpiTampil.totalDesa}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedKey(null);
              setPanelTab('ANOMALI');
            }}
            className={`text-left rounded-2xl px-3.5 py-2.5 border transition-smooth ${
              ringkasan.totalBelumTerpetakan > 0
                ? 'bg-amber-50/80 dark:bg-amber-500/15 border-amber-200/90 dark:border-amber-400/35 hover:bg-amber-100/80 dark:hover:bg-amber-500/20'
                : 'bg-emerald-50/75 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-400/30'
            }`}
          >
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
              <span>Belum Terpetakan</span>
              {ringkasan.totalBelumTerpetakan > 0 && (
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 underline">
                  Audit
                </span>
              )}
            </p>
            <p
              className={`text-lg sm:text-xl font-extrabold tabular-nums mt-0.5 ${
                ringkasan.totalBelumTerpetakan > 0
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {ringkasan.totalBelumTerpetakan.toLocaleString('id-ID')}
              <span className="text-[11px] font-semibold ml-1 opacity-80">
                {ringkasan.totalBelumTerpetakan > 0 ? 'anomali wilayah' : 'semua cocok'}
              </span>
            </p>
          </button>
        </div>

        {/* Pemilih 6 Metrik Choropleth */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Lensa Warna:
          </span>
          {METRIK_PETA_LIST.map((m) => {
            const aktif = metrik === m.id;
            return (
              <button
                key={m.id}
                type="button"
                id={`peta-metrik-${m.id}`}
                onClick={() => {
                  setMetrik(m.id);
                  setActiveBinIndex(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-smooth ${
                  aktif
                    ? 'bg-navy-950 dark:bg-brand-blue text-white border-transparent shadow-xs'
                    : 'bg-white dark:bg-[#162038] text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700/70 hover:border-brand-blue/50'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: m.accentHex }}
                />
                <span>{m.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Bilah Filter Lintas Dimensi + Pencarian Wilayah */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            {/* Pencarian cepat desa/kecamatan */}
            <div className="relative sm:col-span-2 lg:col-span-4">
              <input
                type="text"
                value={cariWilayah}
                onFocus={() => setCariOpen(true)}
                onBlur={() => window.setTimeout(() => setCariOpen(false), 180)}
                onChange={(e) => {
                  setCariWilayah(e.target.value);
                  setCariOpen(true);
                }}
                placeholder="Cari desa atau kecamatan..."
                aria-label="Cari desa atau kecamatan pada peta"
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-brand-blue"
              />
              <svg
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="m20 20-3.5-3.5" />
              </svg>
              {cariOpen && hasilCariWilayah.length > 0 && (
                <div className="absolute left-0 right-0 top-[40px] z-[28] bg-white dark:bg-[#131C33] rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-1 max-h-64 overflow-y-auto">
                  {hasilCariWilayah.map((item) => (
                    <button
                      key={`${item.tipe}-${item.key}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setCariOpen(false);
                        setCariWilayah('');
                        if (item.tipe === 'KECAMATAN') {
                          handlePilihKecamatanDropdown(item.kecamatan);
                        } else {
                          setLevel('DESA');
                          setKecFilter(item.kecamatan);
                          setSelectedLevel('DESA');
                          setSelectedKey(item.key);
                          focusOnBounds(projected.desaBoundsMap.get(item.key), 4.6);
                        }
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50/70 dark:hover:bg-blue-500/15 transition-colors"
                    >
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {item.judul}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.sub}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <select
              value={kecFilter}
              onChange={(e) => handlePilihKecamatanDropdown(e.target.value)}
              aria-label="Saring Kecamatan"
              className="select-clean h-9 px-2.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 lg:col-span-2"
            >
              <option value="ALL">Semua Kecamatan (21)</option>
              {opsiKecamatan.map((k) => (
                <option key={k} value={k}>
                  {`Kec. ${titleCaseWilayah(k)}`}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Saring Status Berkas"
              className="select-clean h-9 px-2.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 lg:col-span-2"
            >
              <option value="ALL">Semua Status</option>
              {STATUS_STANDAR_LIST.map((st) => (
                <option key={st} value={st}>
                  {formatLabelStatus(st)}
                </option>
              ))}
            </select>

            <select
              value={puFilter}
              onChange={(e) => setPuFilter(e.target.value)}
              aria-label="Saring Petugas Ukur (PU)"
              className="select-clean h-9 px-2.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 lg:col-span-2"
            >
              <option value="ALL">Semua PU ({opsiPU.length})</option>
              {opsiPU.map(([nama, cnt]) => (
                <option key={nama} value={nama}>
                  {`${nama} (${cnt})`}
                </option>
              ))}
            </select>

            <select
              value={pgFilter}
              onChange={(e) => setPgFilter(e.target.value)}
              aria-label="Saring Petugas Gambar (PG)"
              className="select-clean h-9 px-2.5 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 lg:col-span-2"
            >
              <option value="ALL">Semua PG ({opsiPG.length})</option>
              {opsiPG.map(([nama, cnt]) => (
                <option key={nama} value={nama}>
                  {`${nama} (${cnt})`}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <PeriodeBulanFilter
              bulanDari={periodeDari}
              bulanSampai={periodeSampai}
              tahunTersedia={tahunTersedia}
              onChangePeriode={(d, s) => {
                setPeriodeDari(d);
                setPeriodeSampai(s);
              }}
            />
            {adaFilterAktif && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Tersaring:{' '}
                  <strong className="text-slate-800 dark:text-slate-100">
                    {berkasTersaring.length.toLocaleString('id-ID')} berkas
                  </strong>
                  {puFilter !== 'ALL' ? ` • PU: ${puFilter}` : ''}
                  {pgFilter !== 'ALL' ? ` • PG: ${pgFilter}` : ''}
                  {statusFilter !== 'ALL' ? ` • Status: ${formatLabelStatus(statusFilter)}` : ''}
                </span>
                <button
                  type="button"
                  onClick={handleResetSemuaFilter}
                  className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline"
                >
                  Reset Filter
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* KANVAS PETA (KIRI) + PANEL INSPECTOR & PERINGKAT (KANAN) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Kanvas Peta Spasial */}
        <section
          ref={mapCardRef}
          id="peta-spasial-canvas-card"
          className={`lg:col-span-8 relative rounded-[22px] overflow-hidden border border-slate-200/80 dark:border-slate-700/60 shadow-card select-none touch-none overscroll-contain ${
            isFullscreen
              ? onSat
                ? 'bg-[#090F21] h-screen w-screen rounded-none'
                : 'bg-[#F8FAFD] dark:bg-[#090F21] h-screen w-screen rounded-none'
              : onSat
              ? 'bg-[#0B1226]'
              : 'bg-[#F8FAFD] dark:bg-[#0B1226]'
          }`}
        >
          {/* Kontrol Zoom Mengambang */}
          <div className="absolute top-3.5 left-3.5 z-20 flex flex-col gap-1.5">
            <div className="flex flex-col rounded-xl overflow-hidden bg-white/95 dark:bg-[#131C33]/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-sm">
              <button
                type="button"
                onClick={() => zoomBy(1.35)}
                aria-label="Perbesar Peta"
                title="Perbesar (+)"
                className="w-9 h-9 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-500/20 font-bold text-base transition-colors border-b border-slate-100 dark:border-slate-800"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.74)}
                aria-label="Perkecil Peta"
                title="Perkecil (-)"
                className="w-9 h-9 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-500/20 font-bold text-base transition-colors border-b border-slate-100 dark:border-slate-800"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => {
                  updateView(DEFAULT_VIEW);
                  if (kecFilter !== 'ALL') setKecFilter('ALL');
                }}
                aria-label="Reset Zoom Peta"
                title="Reset Posisi Peta"
                className="w-9 h-9 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-500/20 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5M5.6 15A8 8 0 0019 12.5M18.4 9A8 8 0 005 11.5" />
                </svg>
              </button>
            </div>
            <span
              id="peta-zoom-indicator"
              className="px-2 py-0.5 rounded-lg bg-white/90 dark:bg-[#131C33]/90 border border-slate-200/70 dark:border-slate-700/60 text-[10.5px] font-bold text-slate-600 dark:text-slate-300 text-center tabular-nums"
            >
              {`${view.k.toFixed(1)}x`}
            </span>
          </div>

          {/* Info Orientasi & Pilihan Basemap (Kanan-Atas) */}
          <div className="absolute top-3.5 right-3.5 z-20 flex flex-col items-end gap-1.5 pointer-events-none">
            <span className="px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#131C33]/90 backdrop-blur-md border border-slate-200/70 dark:border-slate-700/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 shadow-2xs">
              {level === 'DESA' ? 'Layer Desa / Kelurahan' : 'Layer Kecamatan'}
              {kecFilter !== 'ALL' ? ` • ${titleCaseWilayah(kecFilter)}` : ''}
            </span>

            <div
              role="group"
              aria-label="Pilihan peta dasar"
              className="pointer-events-auto inline-flex items-center p-0.5 rounded-xl bg-white/95 dark:bg-[#131C33]/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-sm"
            >
              <button
                id="peta-basemap-polos"
                type="button"
                aria-pressed={!onSat}
                onClick={() => setBasemap('polos')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  !onSat
                    ? 'bg-brand-blue text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                Peta
              </button>
              <button
                id="peta-basemap-satelit"
                type="button"
                aria-pressed={onSat}
                onClick={() => {
                  setBasemap('satelit');
                  setActiveBinIndex(null);
                  setTileErrorCount(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  onSat
                    ? 'bg-brand-blue text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                Satelit
              </button>
            </div>

            {onSat && tileErrorCount >= 4 && (
              <span className="pointer-events-none px-2.5 py-1 rounded-xl bg-amber-50/95 dark:bg-amber-500/15 border border-amber-300/80 dark:border-amber-400/30 text-[10.5px] font-semibold text-amber-800 dark:text-amber-200 shadow-xs">
                Citra satelit gagal dimuat — periksa koneksi internet
              </span>
            )}
          </div>

          {/* SVG Peta Vektor Interaktif */}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            role="img"
            aria-label="Peta Spasial Sebaran Berkas OPNAME Kabupaten Jombang"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            onPointerLeave={() => setHoverInfo(null)}
            onDoubleClick={handleDoubleClick}
            className={`w-full block touch-none ${
              isFullscreen ? 'h-full' : 'h-[430px] sm:h-[540px] lg:h-[620px]'
            } cursor-grab active:cursor-grabbing`}
          >
            <defs>
              <pattern
                id="simon-hutan-pattern"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(35)"
              >
                <rect
                  width="8"
                  height="8"
                  fill={isDark ? '#0E1F1A' : '#E7F2EC'}
                />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="8"
                  stroke={isDark ? 'rgba(52,211,153,0.22)' : 'rgba(16,185,129,0.28)'}
                  strokeWidth="2"
                />
              </pattern>
              <mask
                id="simon-mask-luar-kab"
                maskUnits="userSpaceOnUse"
                x={-20000}
                y={-20000}
                width={40000}
                height={40000}
              >
                <rect x={-20000} y={-20000} width={40000} height={40000} fill="white" />
                {projected.kecPaths.map(({ meta, d }) => (
                  <path key={`mask-kec-${meta.kecamatan}`} d={d} fill="black" />
                ))}
              </mask>
            </defs>

            <g transform={`translate(${view.x}, ${view.y}) scale(${view.k})`}>
              {/* LAYER CITRA SATELIT (Esri World Imagery) */}
              {onSat && (
                <g className="pointer-events-none" aria-hidden="true">
                  {[...baseTiles, ...detailTiles].map((t) => (
                    <image
                      key={t.key}
                      href={t.url}
                      x={t.x}
                      y={t.y}
                      width={t.size + tileSeam}
                      height={t.size + tileSeam}
                      preserveAspectRatio="none"
                      crossOrigin="anonymous"
                      onError={() => setTileErrorCount((c) => c + 1)}
                    />
                  ))}
                  <rect
                    x={-20000}
                    y={-20000}
                    width={40000}
                    height={40000}
                    fill="#020617"
                    fillOpacity={0.5}
                    mask="url(#simon-mask-luar-kab)"
                  />
                </g>
              )}

              {/* LAYER DESA (306 Desa + 4 Hutan Perhutani) */}
              {level === 'DESA' &&
                projected.desaPaths.map(({ meta, d }) => {
                  const agg = ringkasan.perDesa.get(meta.key);
                  const isHutan = Boolean(meta.isKawasanHutan);
                  const isSelected = selectedLevel === 'DESA' && selectedKey === meta.key;
                  const isHovered = hoverInfo?.key === meta.key;
                  const luarKecFilter = kecFilter !== 'ALL' && meta.kecamatan !== kecFilter;
                  const { fill, bin } = isHutan
                    ? { fill: 'url(#simon-hutan-pattern)', bin: -2 }
                    : getFillForAgg(agg);

                  const dimmedByLegend =
                    activeBinIndex !== null && !isHutan && bin !== activeBinIndex;

                  const opacity = luarKecFilter ? 0.2 : dimmedByLegend ? 0.22 : 1;
                  const pathFill = onSat
                    ? isSelected
                      ? 'rgba(229,160,0,0.28)'
                      : isHovered
                      ? 'rgba(255,255,255,0.22)'
                      : luarKecFilter
                      ? 'rgba(2,6,23,0.45)'
                      : 'transparent'
                    : fill;
                  const pathOpacity = onSat ? 1 : opacity;
                  const pathStroke = onSat
                    ? isSelected
                      ? '#E5A000'
                      : isHovered
                      ? '#FFFFFF'
                      : 'rgba(255,255,255,0.55)'
                    : isSelected
                    ? '#E5A000'
                    : isHovered
                    ? isDark
                      ? '#FFFFFF'
                      : '#0A2547'
                    : isDark
                    ? 'rgba(148, 163, 184, 0.26)'
                    : 'rgba(15, 37, 71, 0.22)';

                  return (
                    <path
                      key={meta.key}
                      d={d}
                      fill={pathFill}
                      fillOpacity={pathOpacity}
                      stroke={pathStroke}
                      strokeWidth={
                        (isSelected ? 2.2 : isHovered ? 1.5 : 0.65) / Math.sqrt(view.k)
                      }
                      className="transition-[fill,fill-opacity] duration-150 cursor-pointer"
                      onMouseMove={(e) =>
                        updateHoverPos(e, {
                          key: meta.key,
                          label: isHutan ? 'Kawasan Hutan Perhutani' : titleCaseWilayah(meta.desa),
                          kecamatan: titleCaseWilayah(meta.kecamatan),
                          isHutan,
                          agg,
                        })
                      }
                      onClick={() => {
                        if (gestureRef.current.moved || isHutan) return;
                        setSelectedLevel('DESA');
                        setSelectedKey(meta.key);
                      }}
                    />
                  );
                })}

              {/* LAYER KECAMATAN (21 Poligon) */}
              {level === 'KECAMATAN' &&
                projected.kecPaths.map(({ meta, d, bounds }) => {
                  const agg = ringkasan.perKecamatan.get(meta.kecamatan);
                  const isSelected = selectedLevel === 'KECAMATAN' && selectedKey === meta.kecamatan;
                  const isHovered = hoverInfo?.key === meta.kecamatan;
                  const luarKecFilter = kecFilter !== 'ALL' && meta.kecamatan !== kecFilter;
                  const { fill, bin } = getFillForAgg(agg);
                  const dimmedByLegend = activeBinIndex !== null && bin !== activeBinIndex;
                  const opacity = luarKecFilter ? 0.22 : dimmedByLegend ? 0.22 : 1;
                  const pathFill = onSat
                    ? isSelected
                      ? 'rgba(229,160,0,0.28)'
                      : isHovered
                      ? 'rgba(255,255,255,0.22)'
                      : luarKecFilter
                      ? 'rgba(2,6,23,0.45)'
                      : 'transparent'
                    : fill;
                  const pathOpacity = onSat ? 1 : opacity;
                  const pathStroke = onSat
                    ? isSelected
                      ? '#E5A000'
                      : isHovered
                      ? '#FFFFFF'
                      : 'rgba(255,255,255,0.85)'
                    : isSelected
                    ? '#E5A000'
                    : isHovered
                    ? isDark
                      ? '#FFFFFF'
                      : '#0A2547'
                    : isDark
                    ? 'rgba(226, 232, 240, 0.4)'
                    : 'rgba(10, 37, 71, 0.38)';

                  return (
                    <path
                      key={meta.kecamatan}
                      d={d}
                      fill={pathFill}
                      fillOpacity={pathOpacity}
                      stroke={pathStroke}
                      strokeWidth={
                        (isSelected ? 2.4 : isHovered ? 1.8 : 1.1) / Math.sqrt(view.k)
                      }
                      className="transition-[fill,fill-opacity] duration-150 cursor-pointer"
                      onMouseMove={(e) =>
                        updateHoverPos(e, {
                          key: meta.kecamatan,
                          label: `Kec. ${titleCaseWilayah(meta.kecamatan)}`,
                          kecamatan: `${meta.jumlahDesa} Desa/Kelurahan`,
                          agg,
                        })
                      }
                      onClick={() => {
                        if (gestureRef.current.moved) return;
                        setSelectedLevel('KECAMATAN');
                        setSelectedKey(meta.kecamatan);
                        focusOnBounds(bounds, 3.2);
                      }}
                    />
                  );
                })}

              {/* GARIS BATAS KECAMATAN (Bingkai Orientasi pada mode Desa) */}
              {level === 'DESA' && projected.kecMeshD && (
                <path
                  d={projected.kecMeshD}
                  fill="none"
                  stroke={
                    onSat
                      ? 'rgba(255,255,255,0.9)'
                      : isDark
                      ? 'rgba(241, 245, 249, 0.42)'
                      : 'rgba(10, 37, 71, 0.45)'
                  }
                  strokeWidth={(onSat ? 1.5 : 1.25) / Math.sqrt(view.k)}
                  strokeLinejoin="round"
                  className="pointer-events-none"
                />
              )}

              {/* LABEL KECAMATAN (saat zoom makro) */}
              {!tampilLabelDesa &&
                projected.kecPaths.map(({ meta, centroid }) => {
                  const [cx, cy] = centroid;
                  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
                  const agg = ringkasan.perKecamatan.get(meta.kecamatan);
                  const fontSize = Math.max(7.5, 10.5 / Math.pow(view.k, 0.65));
                  return (
                    <g
                      key={`lbl-kec-${meta.kecamatan}`}
                      transform={`translate(${cx}, ${cy})`}
                      className="pointer-events-none"
                    >
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={fontSize}
                        fontWeight={800}
                        fill={labelDark ? '#F8FAFC' : '#0A2547'}
                        stroke={labelDark ? 'rgba(7,11,24,0.88)' : 'rgba(255,255,255,0.92)'}
                        strokeWidth={3 / Math.pow(view.k, 0.65)}
                        paintOrder="stroke"
                      >
                        {titleCaseWilayah(meta.kecamatan)}
                      </text>
                      {level === 'KECAMATAN' && agg && agg.total > 0 && (
                        <text
                          y={fontSize * 1.15}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={fontSize * 0.9}
                          fontWeight={700}
                          fill={labelDark ? '#7DD3FC' : '#1D4ED8'}
                          stroke={labelDark ? 'rgba(7,11,24,0.9)' : 'rgba(255,255,255,0.94)'}
                          strokeWidth={2.5 / Math.pow(view.k, 0.65)}
                          paintOrder="stroke"
                        >
                          {formatMetricValue(agg)}
                        </text>
                      )}
                    </g>
                  );
                })}

              {/* LABEL DESA + ANGKA (muncul otomatis saat zoom-in atau fokus 1 kecamatan) */}
              {tampilLabelDesa &&
                projected.desaPaths.map(({ meta, centroid, bounds }) => {
                  if (meta.isKawasanHutan) return null;
                  if (kecFilter !== 'ALL' && meta.kecamatan !== kecFilter) return null;
                  const [cx, cy] = centroid;
                  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
                  const agg = ringkasan.perDesa.get(meta.key);
                  const isSel = selectedLevel === 'DESA' && selectedKey === meta.key;
                  const polyW = (bounds[1][0] - bounds[0][0]) * view.k;
                  // Hindari tumpang tindih label di poligon kelurahan kecil saat zoom sedang
                  if (!isSel && polyW < 34) return null;
                  const valText = formatMetricValue(agg);
                  const fontSize = Math.max(2.2, (isSel ? 11.5 : 9.6) / view.k);
                  return (
                    <g
                      key={`lbl-desa-${meta.key}`}
                      transform={`translate(${cx}, ${cy})`}
                      className="pointer-events-none"
                    >
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={fontSize}
                        fontWeight={isSel ? 800 : 700}
                        fill={labelDark ? '#F8FAFC' : '#0F172A'}
                        stroke={labelDark ? 'rgba(7,11,24,0.92)' : 'rgba(255,255,255,0.94)'}
                        strokeWidth={2.6 / view.k}
                        paintOrder="stroke"
                      >
                        {titleCaseWilayah(meta.desa)}
                      </text>
                      {agg && agg.total > 0 && (
                        <text
                          y={fontSize * 1.18}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={fontSize * 0.94}
                          fontWeight={800}
                          fill={labelDark ? '#FCD34D' : '#1D4ED8'}
                          stroke={labelDark ? 'rgba(7,11,24,0.94)' : 'rgba(255,255,255,0.96)'}
                          strokeWidth={2.4 / view.k}
                          paintOrder="stroke"
                        >
                          {valText}
                        </text>
                      )}
                    </g>
                  );
                })}
            </g>
          </svg>

          {/* Petunjuk Gestur Singkat (hilang setelah gestur pertama) */}
          {showGestureHint && (
            <div
              id="peta-gesture-hint"
              className={`pointer-events-none absolute right-3.5 ${
                onSat ? 'bottom-[126px] sm:bottom-[104px]' : 'bottom-[112px] sm:bottom-[88px]'
              } z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 dark:bg-[#131C33]/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 shadow-sm`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-brand-blue dark:bg-sky-400 shrink-0" />
              <span>
                {isCoarsePointer
                  ? '1 jari geser • 2 jari cubit untuk zoom'
                  : 'Scroll untuk zoom • Seret untuk geser • Klik ganda perbesar'}
              </span>
            </div>
          )}

          {/* Legenda Interaktif Mengambang (Kiri Bawah) */}
          <div
            id="peta-legenda-card"
            className="absolute bottom-3 left-3 right-3 sm:right-auto z-20 max-w-full sm:max-w-[520px] rounded-2xl bg-white/95 dark:bg-[#10182E]/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 px-3 py-2.5 shadow-md"
          >
            {onSat ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Mode Citra Satelit
                  </span>
                  <button
                    type="button"
                    onClick={() => setBasemap('polos')}
                    className="text-[10.5px] font-bold text-brand-blue dark:text-sky-400 hover:underline shrink-0"
                  >
                    Tampilkan Warna
                  </button>
                </div>
                <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                  Warna jumlah berkas disembunyikan; garis batas dan label tetap tampil. Angka pada label = {metrikCfg.label}.
                </p>
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {ESRI_ATTRIBUTION}
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {`Legenda: ${metrikCfg.label}`}
                    <span className="font-normal text-slate-400 ml-1">(klik kelas untuk sorot)</span>
                  </span>
                  {activeBinIndex !== null && (
                    <button
                      type="button"
                      onClick={() => setActiveBinIndex(null)}
                      className="text-[10.5px] font-bold text-brand-blue hover:underline"
                    >
                      Tampilkan Semua
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveBinIndex((prev) => (prev === -1 ? null : -1))}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-smooth ${
                      activeBinIndex === -1
                        ? 'border-brand-blue ring-2 ring-brand-blue/25 bg-blue-50/50 dark:bg-blue-500/15'
                        : 'border-slate-200/80 dark:border-slate-700/70 bg-white/70 dark:bg-[#162038]/70'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-sm border border-slate-300 dark:border-slate-600"
                      style={{
                        backgroundColor: isDark ? skala.zeroColorDark : skala.zeroColorLight,
                      }}
                    />
                    <span className="text-slate-600 dark:text-slate-300 tabular-nums">0</span>
                  </button>

                  {skala.bins.map((b) => {
                    const aktif = activeBinIndex === b.index;
                    return (
                      <button
                        key={b.index}
                        type="button"
                        onClick={() => setActiveBinIndex((prev) => (prev === b.index ? null : b.index))}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-smooth ${
                          aktif
                            ? 'border-brand-blue ring-2 ring-brand-blue/25 bg-blue-50/50 dark:bg-blue-500/15'
                            : 'border-slate-200/80 dark:border-slate-700/70 bg-white/70 dark:bg-[#162038]/70'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm border border-black/10 dark:border-white/15"
                          style={{ backgroundColor: isDark ? b.colorDark : b.colorLight }}
                        />
                        <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                          {b.label}
                        </span>
                      </button>
                    );
                  })}

                  {level === 'DESA' && (
                    <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                      <span className="w-3 h-3 rounded-sm bg-emerald-100 dark:bg-emerald-950 border border-emerald-400/50" />
                      <span>Hutan</span>
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Tooltip Hover Melayang */}
          {hoverInfo && (
            <div
              className="pointer-events-none absolute z-[25] w-56 rounded-2xl bg-navy-950/95 dark:bg-[#0D1529]/95 text-white px-3.5 py-2.5 shadow-tooltip border border-white/15"
              style={{
                left: hoverInfo.left,
                top: hoverInfo.top,
                transform: hoverInfo.flipUp ? 'translateY(-100%)' : 'none',
              }}
            >
              <p className="text-[13px] font-extrabold leading-tight truncate">
                {hoverInfo.label}
              </p>
              <p className="text-[10.5px] font-semibold text-amber-300 mt-0.5">
                {hoverInfo.isHutan ? `Kec. ${hoverInfo.kecamatan}` : `Kec. ${hoverInfo.kecamatan}`}
              </p>
              {hoverInfo.isHutan ? (
                <p className="text-[11px] text-slate-300 mt-1.5">
                  Area hutan Perhutani (bukan wilayah administrasi desa).
                </p>
              ) : (
                <>
                  <div className="mt-2 pt-2 border-t border-white/10 flex items-baseline justify-between">
                    <span className="text-[11px] text-slate-300">{metrikCfg.label}</span>
                    <span className="text-base font-extrabold text-sky-300 tabular-nums">
                      {formatMetricValue(hoverInfo.agg)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 mt-1.5 text-[10px] text-slate-300 tabular-nums">
                    <div>
                      <span className="block text-slate-400">Total</span>
                      <strong className="text-white">
                        {(hoverInfo.agg?.total || 0).toLocaleString('id-ID')}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-slate-400">Aktif</span>
                      <strong className="text-amber-300">
                        {(hoverInfo.agg?.aktif || 0).toLocaleString('id-ID')}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-slate-400">&gt;14 Hr</span>
                      <strong className="text-rose-300">
                        {(hoverInfo.agg?.lebih14 || 0).toLocaleString('id-ID')}
                      </strong>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </section>

        {/* PANEL SAMPING: INSPECTOR DESA / PERINGKAT & AUDIT */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#10172A] rounded-[22px] border border-slate-200/80 dark:border-slate-700/60 shadow-card overflow-hidden">
          {selectedAgg ? (
            <div className="p-4 sm:p-5 space-y-4">
              {/* Header Wilayah Terpilih */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <PinRowButton
                      pinned={
                        selectedLevel === 'DESA'
                          ? pinDesa.isPinned(`${selectedAgg.kecamatan}::${selectedAgg.queryDesa}`)
                          : pinKec.isPinned(selectedAgg.kecamatan)
                      }
                      itemKey={
                        selectedLevel === 'DESA'
                          ? `${selectedAgg.kecamatan}::${selectedAgg.queryDesa}`
                          : selectedAgg.kecamatan
                      }
                      label={selectedAgg.desa}
                      size="xs"
                      onToggle={() => {
                        if (selectedLevel === 'DESA') {
                          pinDesa.togglePin(`${selectedAgg.kecamatan}::${selectedAgg.queryDesa}`);
                        } else {
                          pinKec.togglePin(selectedAgg.kecamatan);
                        }
                      }}
                    />
                    <h2 className="text-base sm:text-[17px] font-extrabold text-slate-900 dark:text-white truncate">
                      {selectedLevel === 'KECAMATAN'
                        ? `Kec. ${titleCaseWilayah(selectedAgg.kecamatan)}`
                        : titleCaseWilayah(selectedAgg.desa)}
                    </h2>
                  </div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedLevel === 'KECAMATAN'
                      ? `${selectedAgg.desaBerberkas || 0} dari ${selectedAgg.jumlahDesa || 0} desa memiliki berkas`
                      : `Kecamatan ${titleCaseWilayah(selectedAgg.kecamatan)}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 shrink-0"
                >
                  Ringkasan
                </button>
              </div>

              {/* 4 KPI Mini Wilayah */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl p-2.5 bg-[#F7F9FC] dark:bg-[#162038] border border-slate-100 dark:border-slate-700/60">
                  <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                    Total Berkas
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {selectedAgg.total.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="rounded-xl p-2.5 bg-emerald-50/75 dark:bg-emerald-500/15 border border-emerald-100 dark:border-emerald-400/30">
                  <span className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Selesai ({selectedAgg.persenTuntas}%)
                  </span>
                  <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {selectedAgg.selesai.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="rounded-xl p-2.5 bg-amber-50/75 dark:bg-amber-500/15 border border-amber-100 dark:border-amber-400/30">
                  <span className="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
                    Belum Setor PU
                  </span>
                  <p className="text-lg font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
                    {selectedAgg.belumSetorPU.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="rounded-xl p-2.5 bg-rose-50/75 dark:bg-rose-500/15 border border-rose-100 dark:border-rose-400/30">
                  <span className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                    Tunggakan &gt;14 Hr
                  </span>
                  <p className="text-lg font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
                    {selectedAgg.lebih14.toLocaleString('id-ID')}
                  </p>
                </div>
              </div>

              {/* Progres Tuntas */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-500 dark:text-slate-400">Progres Penyelesaian</span>
                  <span className="text-slate-800 dark:text-slate-100 tabular-nums">
                    {formatPersen(selectedAgg.selesai, selectedAgg.total)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand-blue to-emerald-500 transition-all duration-300"
                    style={{ width: `${selectedAgg.persenTuntas}%` }}
                  />
                </div>
              </div>

              {/* Tahapan Antrean */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Tahapan Berjalan
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums">
                    PU: {selectedAgg.belumSetorPU}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 tabular-nums">
                    PG: {selectedAgg.prosesPG}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 tabular-nums">
                    Korsub: {selectedAgg.verifikasiKorsub}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 tabular-nums">
                    Antre Kasi: {selectedAgg.antreKasi}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 tabular-nums">
                    Siap Kirim: {selectedAgg.kasiBelumSelesai}
                  </span>
                </div>
              </div>

              {/* Komposisi Status */}
              {selectedAgg.total > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Komposisi Status
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(selectedAgg.perStatus)
                      .sort((a, b) => b[1] - a[1])
                      .map(([st, count]) => (
                        <span
                          key={st}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${gayaLencanaStatus(
                            st
                          )}`}
                        >
                          <span>{formatLabelStatus(st)}</span>
                          <span className="tabular-nums">{count}</span>
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {/* Daftar PU & PG Aktif di Wilayah Ini */}
              {selectedAgg.topPU.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Petugas Ukur (PU) di Wilayah Ini
                  </p>
                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                    {selectedAgg.topPU.map((pu) => (
                      <button
                        key={pu.nama}
                        type="button"
                        onClick={() => setPuFilter((prev) => (prev === pu.nama ? 'ALL' : pu.nama))}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                          puFilter === pu.nama
                            ? 'bg-brand-blue text-white font-bold'
                            : 'bg-[#F7F9FC] dark:bg-[#162038] hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 font-semibold'
                        }`}
                      >
                        <span className="truncate">{pu.nama}</span>
                        <span className="tabular-nums shrink-0 ml-2">
                          {pu.total} berkas{pu.belumSetor > 0 ? ` (${pu.belumSetor} blm setor)` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Tombol Aksi Drill-Down */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <button
                  id="btn-peta-lihat-berkas"
                  type="button"
                  disabled={selectedAgg.total === 0}
                  onClick={() =>
                    onLihatBerkasWilayah(
                      selectedAgg.kecamatan,
                      selectedLevel === 'DESA' ? selectedAgg.queryDesa : undefined,
                      {
                        pu: puFilter !== 'ALL' ? puFilter : undefined,
                        pg: pgFilter !== 'ALL' ? pgFilter : undefined,
                        status: statusFilter !== 'ALL' ? statusFilter : undefined,
                      }
                    )
                  }
                  className="w-full h-10 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-45 text-white text-xs font-bold shadow-blue-glow transition-smooth"
                >
                  {selectedAgg.total === 0
                    ? 'Belum Ada Berkas di Wilayah Ini'
                    : `Lihat ${selectedAgg.total.toLocaleString('id-ID')} Berkas di Pantau Berkas`}
                </button>
                {selectedLevel === 'DESA' && kecFilter !== selectedAgg.kecamatan && (
                  <button
                    type="button"
                    onClick={() => handlePilihKecamatanDropdown(selectedAgg.kecamatan)}
                    className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#162038] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-smooth"
                  >
                    {`Fokus ke Kecamatan ${titleCaseWilayah(selectedAgg.kecamatan)}`}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              {/* Tab Panel Kanan: Peringkat Tertinggi vs Audit Belum Terpetakan */}
              <div className="grid grid-cols-2 border-b border-slate-100 dark:border-slate-800 bg-[#F7F9FC] dark:bg-[#141D33]">
                <button
                  type="button"
                  onClick={() => setPanelTab('PERINGKAT')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 transition-colors ${
                    panelTab === 'PERINGKAT'
                      ? 'border-brand-blue text-brand-blue dark:text-sky-300 bg-white dark:bg-[#10172A]'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {`Peringkat ${level === 'DESA' ? 'Desa' : 'Kecamatan'}`}
                </button>
                <button
                  type="button"
                  onClick={() => setPanelTab('ANOMALI')}
                  className={`py-3 px-3 text-xs font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${
                    panelTab === 'ANOMALI'
                      ? 'border-amber-500 text-amber-700 dark:text-amber-300 bg-white dark:bg-[#10172A]'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>Belum Terpetakan</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                      ringkasan.totalBelumTerpetakan > 0
                        ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {ringkasan.totalBelumTerpetakan}
                  </span>
                </button>
              </div>

              {panelTab === 'PERINGKAT' ? (
                <div className="p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Teratas berdasarkan <strong className="text-slate-700 dark:text-slate-200">{metrikCfg.label}</strong>
                    </span>
                    <span className="tabular-nums">{daftarPeringkat.length} wilayah</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[500px] overflow-y-auto pr-1">
                    {daftarPeringkat.length === 0 ? (
                      <p className="py-10 text-center text-xs text-slate-400">
                        Tidak ada wilayah yang cocok dengan filter saat ini.
                      </p>
                    ) : (
                      daftarPeringkat.slice(0, 20).map((item, idx) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            setSelectedLevel(level);
                            setSelectedKey(level === 'DESA' ? item.key : item.kecamatan);
                            if (level === 'DESA') {
                              focusOnBounds(projected.desaBoundsMap.get(item.key), 4.4);
                            } else {
                              focusOnBounds(projected.kecBoundsMap.get(item.kecamatan), 3.2);
                            }
                          }}
                          className="w-full py-2.5 px-2 text-left hover:bg-blue-50/50 dark:hover:bg-blue-500/12 rounded-xl flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10.5px] font-extrabold text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-bold text-slate-800 dark:text-slate-100 truncate">
                                {level === 'KECAMATAN'
                                  ? `Kec. ${titleCaseWilayah(item.kecamatan)}`
                                  : titleCaseWilayah(item.desa)}
                              </p>
                              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                                {level === 'KECAMATAN'
                                  ? `${item.desaBerberkas || 0}/${item.jumlahDesa || 0} desa • ${item.aktif} aktif`
                                  : `Kec. ${titleCaseWilayah(item.kecamatan)} • ${item.aktif} aktif`}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-brand-blue dark:text-sky-300 text-xs font-extrabold tabular-nums">
                              {formatMetricValue(item)}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 sm:p-4 space-y-2.5">
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Daftar berkas yang pasangan kecamatan &amp; desanya belum cocok dengan batas resmi
                    Kab. Jombang (mis. salah kolom kecamatan atau typo penulisan).
                  </p>
                  {ringkasan.belumTerpetakan.length === 0 ? (
                    <div className="rounded-xl p-6 bg-emerald-50/75 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-400/30 text-center">
                      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        100% berkas berhasil dipetakan ke poligon desa!
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[470px] overflow-y-auto pr-1">
                      {ringkasan.belumTerpetakan.map((item) => (
                        <div
                          key={item.pairKey}
                          className="rounded-xl p-3 bg-amber-50/60 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/25 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                {`${item.kecamatan} · ${item.desa}`}
                              </p>
                              <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5 leading-snug">
                                {item.saran}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-amber-200/70 dark:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-[11px] font-extrabold tabular-nums shrink-0">
                              {`${item.jumlah} berkas`}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                              Contoh: {item.contohNoBerkas.join(', ')}
                            </span>
                            <button
                              type="button"
                              onClick={() => onLihatBerkasQuery(item.desa !== '(KOSONG)' ? item.desa : item.kecamatan)}
                              className="text-[11px] font-bold text-brand-blue hover:underline shrink-0"
                            >
                              Periksa di Pantau →
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
