import {
  adalahAntreKasi,
  adalahBelumSetorPU,
  adalahKasiBelumSelesai,
  adalahProsesPG,
  adalahStatusTuntas,
  adalahVerifikasiKorsub,
  hitungLamaHari,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import type {
  AgregasiWilayahSpasial,
  BerkasBelumTerpetakanGroup,
  BerkasRecord,
  FiturDesaMeta,
  MetrikPeta,
  PetugasSpasialRingkas,
  RingkasanSpasialKabupaten,
} from '@/types/simon';

/** Alias typo nama kecamatan yang muncul di Excel / Google Sheets OPNAME. */
const ALIAS_KECAMATAN: Record<string, string> = {
  KSAMBEN: 'KESAMBEN',
  MUSIKAN: 'NGUSIKAN',
  MOJAGUNG: 'MOJOAGUNG',
  KUSU: 'KUDU',
  BANDARKEDUNGMULYO: 'BANDARKEDUNGMULYO',
};

/**
 * Alias variasi ejaan & typo minor desa/kelurahan pada kecamatan yang sudah benar.
 * Sengaja TIDAK memetakan kasus salah kolom kecamatan (mis. JOMBANG | DIWEK atau SUMBERTEGUH | KUDU)
 * agar anomali input data tetap terlihat jujur pada Panel Audit Berkas Belum Terpetakan.
 */
const ALIAS_DESA_PER_KEC: Record<string, string> = {
  'BANDARKEDUNGMULYO::KARANGDANGAN': 'BANDARKEDUNGMULYO::KARANGDAGANGAN',
  'DIWEK::DEMPOKGROGOL': 'DIWEK::GROGOL',
  'DIWEK::KEDAWUNG': 'DIWEK::KEDAWONG',
  'GUDO::GEMPOLEGUNDI': 'GUDO::GEMPOLLEGUNDI',
  'GUDO::KRENGBANGAN': 'GUDO::KREMBANGAN',
  'GUDO::PLUMBONGEMBANG': 'GUDO::PLUMBONGAMBANG',
  'JOMBANG::KEPANJENG': 'JOMBANG::KEPANJEN',
  'JOMBANG::SUMBEREJO': 'JOMBANG::SUMBERJO',
  'KABUH::SUMBERINGIN': 'KABUH::SUMBERRINGIN',
  'KUDU::BAKALANRAYONG': 'KUDU::BAKALANRAYUNG',
  'KUDU::BAKALANRUYUNG': 'KUDU::BAKALANRAYUNG',
  'MOJOWARNO::GROBOKAN': 'MOJOWARNO::GROBOGAN',
  'MOJOWARNO::MEGANTO': 'MOJOWARNO::MENGANTO',
  'PERAK::CANGKRING': 'PERAK::CANGKRINGRANDU',
  'PERAK::CANGRINGRANDU': 'PERAK::CANGKRINGRANDU',
  'PERAK::PLOSOSGENUK': 'PERAK::PLOSOGENUK',
  'PETERONGAN::MENCAR': 'PETERONGAN::MANCAR',
  'PETERONGAN::TUGUSEMBERJO': 'PETERONGAN::TUGUSUMBERJO',
  'PLOSO::DAITUNGGAL': 'PLOSO::DADITUNGGAL',
  'PLOSO::PANDABLOLE': 'PLOSO::PANDANBLOLE',
  'PLOSO::PEGERTANJUNG': 'PLOSO::PAGERTANJUNG',
  'SUMOBITO::MADIOPURO': 'SUMOBITO::MADYOPURO',
  'SUMOBITO::MENTURO': 'SUMOBITO::MENTORO',
  'TEMBELANG::KEPUHDUKU': 'TEMBELANG::KEPUHDOKO',
  'TEMBELANG::PLULOGEDANG': 'TEMBELANG::PULOGEDANG',
  'TEMBELANG::SENTUK': 'TEMBELANG::SENTUL',
  'WONOSALAM::FPANGLUNGAN': 'WONOSALAM::PANGLUNGAN',
};

export interface MetrikPetaConfig {
  id: MetrikPeta;
  label: string;
  shortLabel: string;
  satuan: string;
  deskripsi: string;
  paletteLight: readonly [string, string, string, string, string];
  paletteDark: readonly [string, string, string, string, string];
  accentHex: string;
}

export const METRIK_PETA_LIST: readonly MetrikPetaConfig[] = [
  {
    id: 'total',
    label: 'Total Berkas',
    shortLabel: 'Total',
    satuan: 'berkas',
    deskripsi: 'Sebaran jumlah seluruh berkas OPNAME di tiap desa.',
    paletteLight: ['#DBEAFE', '#93C5FD', '#3B82F6', '#1D4ED8', '#1E3A8A'],
    paletteDark: ['#172554', '#1E3A8A', '#2563EB', '#38BDF8', '#7DD3FC'],
    accentHex: '#257CFF',
  },
  {
    id: 'aktif',
    label: 'Belum Tuntas',
    shortLabel: 'Belum Tuntas',
    satuan: 'berkas',
    deskripsi: 'Konsentrasi berkas aktif yang belum selesai (non-PHP/Ditutup).',
    paletteLight: ['#FEF3C7', '#FCD34D', '#F59E0B', '#D97706', '#92400E'],
    paletteDark: ['#451A03', '#78350F', '#B45309', '#F59E0B', '#FCD34D'],
    accentHex: '#F59E0B',
  },
  {
    id: 'belumSetorPU',
    label: 'Belum Setor PU',
    shortLabel: 'Belum Setor PU',
    satuan: 'berkas',
    deskripsi: 'Hotspot berkas ukur yang belum disetor Petugas Ukur (PU).',
    paletteLight: ['#FFEDD5', '#FDBA74', '#FB923C', '#EA580C', '#9A3412'],
    paletteDark: ['#431407', '#7C2D12', '#C2410C', '#FB923C', '#FDBA74'],
    accentHex: '#EA580C',
  },
  {
    id: 'lebih14',
    label: 'Tunggakan > 14 Hari',
    shortLabel: '> 14 Hari',
    satuan: 'berkas',
    deskripsi: 'Desa dengan berkas belum tuntas yang bertahan lebih dari 14 hari.',
    paletteLight: ['#FFE4E6', '#FDA4AF', '#FB7185', '#E11D48', '#881337'],
    paletteDark: ['#4C0519', '#881337', '#BE123C', '#FB7185', '#FDA4AF'],
    accentHex: '#E11D48',
  },
  {
    id: 'persenTuntas',
    label: 'Persentase Tuntas',
    shortLabel: '% Tuntas',
    satuan: '%',
    deskripsi: 'Capaian persentase penyelesaian berkas pada tiap desa.',
    paletteLight: ['#D1FAE5', '#6EE7B7', '#34D399', '#059669', '#065F46'],
    paletteDark: ['#022C22', '#064E3B', '#047857', '#10B981', '#6EE7B7'],
    accentHex: '#10B981',
  },
  {
    id: 'anomali',
    label: 'Berkas Anomali',
    shortLabel: 'Anomali',
    satuan: 'berkas',
    deskripsi: 'Sebaran berkas ganda, tahun/tanggal janggal, atau tidak di unggahan terakhir.',
    paletteLight: ['#F3E8FF', '#D8B4FE', '#A855F7', '#7E22CE', '#581C87'],
    paletteDark: ['#2E1065', '#4C1D95', '#6D28D9', '#A855F7', '#D8B4FE'],
    accentHex: '#9333EA',
  },
];

export function getMetrikPetaConfig(metrik: MetrikPeta): MetrikPetaConfig {
  return METRIK_PETA_LIST.find((m) => m.id === metrik) ?? METRIK_PETA_LIST[0];
}

/** Bersihkan token wilayah (hapus prefiks DESA/DS./KEL. & seluruh tanda baca/spasi). */
export function bersihkanTokenWilayah(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^(DESA|DS\.?|KELURAHAN|KEL\.?)\s+/i, '')
    .replace(/[^A-Z0-9]/g, '');
}

/** Normalisasi composite key `(kecamatan, desa)` dengan kamus alias typo resmi. */
export function normalisasiKunciWilayah(
  kecamatanRaw: string | null | undefined,
  desaRaw: string | null | undefined
): { kecKey: string; desaKey: string; compositeKey: string } {
  const kecToken = bersihkanTokenWilayah(kecamatanRaw);
  const kecKey = ALIAS_KECAMATAN[kecToken] || kecToken;
  const desaKey = bersihkanTokenWilayah(desaRaw);
  const rawComposite = `${kecKey}::${desaKey}`;
  const aliased = ALIAS_DESA_PER_KEC[rawComposite] || rawComposite;
  const [finalKec, finalDesa] = aliased.split('::');
  return {
    kecKey: finalKec || kecKey,
    desaKey: finalDesa || desaKey,
    compositeKey: aliased,
  };
}

interface MutableAgg {
  key: string;
  desa: string;
  kecamatan: string;
  kodeDesa?: string;
  isKawasanHutan?: boolean;
  queryDesaCounts: Map<string, number>;
  total: number;
  selesai: number;
  aktif: number;
  belumSetorPU: number;
  prosesPG: number;
  verifikasiKorsub: number;
  antreKasi: number;
  kasiBelumSelesai: number;
  lebih14: number;
  anomali: number;
  perStatus: Record<string, number>;
  puMap: Map<string, PetugasSpasialRingkas>;
  pgMap: Map<string, PetugasSpasialRingkas>;
  jumlahDesa?: number;
}

function createMutableAgg(meta: {
  key: string;
  desa: string;
  kecamatan: string;
  kodeDesa?: string;
  isKawasanHutan?: boolean;
  jumlahDesa?: number;
}): MutableAgg {
  return {
    ...meta,
    queryDesaCounts: new Map(),
    total: 0,
    selesai: 0,
    aktif: 0,
    belumSetorPU: 0,
    prosesPG: 0,
    verifikasiKorsub: 0,
    antreKasi: 0,
    kasiBelumSelesai: 0,
    lebih14: 0,
    anomali: 0,
    perStatus: {},
    puMap: new Map(),
    pgMap: new Map(),
  };
}

function accumulateBerkas(agg: MutableAgg, b: BerkasRecord): void {
  const tuntas = adalahStatusTuntas(b.statusStandar);
  const belumPU = adalahBelumSetorPU(b);
  const lama = hitungLamaHari(b.tanggalPosisiISO);
  const lebih14 = !tuntas && lama !== null && lama > 14;
  const isAnomali = Boolean(
    b.berkasGanda || b.tahunJanggal || b.tanggalJanggal || b.tidakDiUnggahanTerakhir
  );

  agg.total += 1;
  if (tuntas) agg.selesai += 1;
  else agg.aktif += 1;
  if (belumPU) agg.belumSetorPU += 1;
  if (adalahProsesPG(b)) agg.prosesPG += 1;
  if (adalahVerifikasiKorsub(b)) agg.verifikasiKorsub += 1;
  if (adalahAntreKasi(b)) agg.antreKasi += 1;
  if (adalahKasiBelumSelesai(b)) agg.kasiBelumSelesai += 1;
  if (lebih14) agg.lebih14 += 1;
  if (isAnomali) agg.anomali += 1;

  const statusKey = String(b.statusStandar || 'Lainnya');
  agg.perStatus[statusKey] = (agg.perStatus[statusKey] || 0) + 1;

  const desaNorm = normalisasiNamaTeks(b.desa || '');
  if (desaNorm) {
    agg.queryDesaCounts.set(desaNorm, (agg.queryDesaCounts.get(desaNorm) || 0) + 1);
  }

  const pu = normalisasiNamaTeks(b.namaPU || '');
  if (pu) {
    const entry = agg.puMap.get(pu) || { nama: pu, total: 0, aktif: 0, belumSetor: 0 };
    entry.total += 1;
    if (!tuntas) entry.aktif += 1;
    if (belumPU) entry.belumSetor += 1;
    agg.puMap.set(pu, entry);
  }

  const pg = normalisasiNamaTeks(b.namaPG || '');
  if (pg) {
    const entry = agg.pgMap.get(pg) || { nama: pg, total: 0, aktif: 0, belumSetor: 0 };
    entry.total += 1;
    if (!tuntas) entry.aktif += 1;
    if (adalahProsesPG(b)) entry.belumSetor += 1;
    agg.pgMap.set(pg, entry);
  }
}

function finalizeAgg(agg: MutableAgg, desaBerberkas?: number): AgregasiWilayahSpasial {
  let queryDesa = agg.desa;
  let bestCount = -1;
  for (const [label, count] of agg.queryDesaCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      queryDesa = label;
    }
  }

  const topPU = Array.from(agg.puMap.values())
    .sort((a, b) => b.belumSetor - a.belumSetor || b.aktif - a.aktif || b.total - a.total)
    .slice(0, 6);

  const topPG = Array.from(agg.pgMap.values())
    .sort((a, b) => b.belumSetor - a.belumSetor || b.aktif - a.aktif || b.total - a.total)
    .slice(0, 6);

  return {
    key: agg.key,
    desa: agg.desa,
    kecamatan: agg.kecamatan,
    kodeDesa: agg.kodeDesa,
    isKawasanHutan: agg.isKawasanHutan,
    queryDesa,
    total: agg.total,
    selesai: agg.selesai,
    aktif: agg.aktif,
    belumSetorPU: agg.belumSetorPU,
    prosesPG: agg.prosesPG,
    verifikasiKorsub: agg.verifikasiKorsub,
    antreKasi: agg.antreKasi,
    kasiBelumSelesai: agg.kasiBelumSelesai,
    lebih14: agg.lebih14,
    anomali: agg.anomali,
    persenTuntas: agg.total ? Math.round((agg.selesai / agg.total) * 100) : 0,
    perStatus: agg.perStatus,
    topPU,
    topPG,
    jumlahDesa: agg.jumlahDesa,
    desaBerberkas,
  };
}

/**
 * Mengagregasi daftar berkas OPNAME ke seluruh fitur desa & kecamatan Kabupaten Jombang.
 * Menjamin rekonsiliasi 100%: `totalTerpetakan + totalBelumTerpetakan === daftarBerkas.length`.
 */
export function bangunAgregasiSpasial(
  daftarBerkas: BerkasRecord[],
  daftarFiturDesa: FiturDesaMeta[]
): RingkasanSpasialKabupaten {
  const desaAcc = new Map<string, MutableAgg>();
  const kecAcc = new Map<string, MutableAgg>();
  const desaIndexByToken = new Map<string, FiturDesaMeta[]>();
  const validKecSet = new Set<string>();

  for (const f of daftarFiturDesa) {
    desaAcc.set(
      f.key,
      createMutableAgg({
        key: f.key,
        desa: f.desa,
        kecamatan: f.kecamatan,
        kodeDesa: f.kodeDesa,
        isKawasanHutan: f.isKawasanHutan,
      })
    );
    validKecSet.add(f.kecamatan);
    if (!kecAcc.has(f.kecamatan)) {
      kecAcc.set(
        f.kecamatan,
        createMutableAgg({
          key: f.kecamatan,
          desa: f.kecamatan,
          kecamatan: f.kecamatan,
          jumlahDesa: 0,
        })
      );
    }
    if (!f.isKawasanHutan) {
      const kecObj = kecAcc.get(f.kecamatan)!;
      kecObj.jumlahDesa = (kecObj.jumlahDesa || 0) + 1;
      const dToken = bersihkanTokenWilayah(f.desa);
      const list = desaIndexByToken.get(dToken) || [];
      list.push(f);
      desaIndexByToken.set(dToken, list);
    }
  }

  let totalTerpetakan = 0;
  let totalBelumTerpetakan = 0;
  const unmatchedMap = new Map<
    string,
    {
      kecamatan: string;
      desa: string;
      jumlah: number;
      saran: string;
      contohNoBerkas: string[];
    }
  >();

  for (const b of daftarBerkas) {
    const rawKec = String(b.kecamatan || b.kecamatanAsli || '').trim().toUpperCase();
    const rawDesa = normalisasiNamaTeks(b.desa || '');
    const { kecKey, desaKey, compositeKey } = normalisasiKunciWilayah(rawKec, rawDesa);

    const targetDesa = desaAcc.get(compositeKey);
    if (targetDesa && !targetDesa.isKawasanHutan) {
      accumulateBerkas(targetDesa, b);
      const targetKec = kecAcc.get(targetDesa.kecamatan);
      if (targetKec) accumulateBerkas(targetKec, b);
      totalTerpetakan += 1;
      continue;
    }

    totalBelumTerpetakan += 1;
    const pairKey = `${rawKec || '(KOSONG)'}::${rawDesa || '(KOSONG)'}`;
    let entry = unmatchedMap.get(pairKey);
    if (!entry) {
      let saran = 'Periksa ejaan nama desa & kecamatan di data OPNAME.';
      const swappedCandidates = validKecSet.has(desaKey)
        ? desaAcc.get(`${desaKey}::${kecKey}`)
        : undefined;
      const crossDesa = desaIndexByToken.get(desaKey) || [];
      if (swappedCandidates) {
        saran = `Kolom tertukar? Mungkin Kec. ${swappedCandidates.kecamatan}, Desa ${swappedCandidates.desa}.`;
      } else if (crossDesa.length > 0) {
        const lokasi = crossDesa
          .slice(0, 2)
          .map((c) => `Kec. ${c.kecamatan}`)
          .join(' / ');
        saran = `Nama desa "${rawDesa}" terdaftar di ${lokasi}.`;
      } else if (!validKecSet.has(kecKey)) {
        saran = `Kecamatan "${rawKec || '-'}" tidak termasuk 21 kecamatan resmi Kab. Jombang.`;
      }
      entry = {
        kecamatan: rawKec || '(KOSONG)',
        desa: rawDesa || '(KOSONG)',
        jumlah: 0,
        saran,
        contohNoBerkas: [],
      };
      unmatchedMap.set(pairKey, entry);
    }
    entry.jumlah += 1;
    if (entry.contohNoBerkas.length < 3) {
      entry.contohNoBerkas.push(`${b.noBerkas}/${b.tahun}`);
    }
  }

  const perDesa = new Map<string, AgregasiWilayahSpasial>();
  const daftarDesa: AgregasiWilayahSpasial[] = [];
  const desaBerberkasPerKec = new Map<string, number>();
  let totalDesaResmi = 0;
  let desaBerberkas = 0;

  for (const agg of desaAcc.values()) {
    const fin = finalizeAgg(agg);
    perDesa.set(fin.key, fin);
    if (!fin.isKawasanHutan) {
      totalDesaResmi += 1;
      daftarDesa.push(fin);
      if (fin.total > 0) {
        desaBerberkas += 1;
        desaBerberkasPerKec.set(
          fin.kecamatan,
          (desaBerberkasPerKec.get(fin.kecamatan) || 0) + 1
        );
      }
    }
  }

  const perKecamatan = new Map<string, AgregasiWilayahSpasial>();
  const daftarKecamatan: AgregasiWilayahSpasial[] = [];
  let kecamatanBerberkas = 0;

  for (const agg of kecAcc.values()) {
    const fin = finalizeAgg(agg, desaBerberkasPerKec.get(agg.kecamatan) || 0);
    perKecamatan.set(fin.kecamatan, fin);
    daftarKecamatan.push(fin);
    if (fin.total > 0) kecamatanBerberkas += 1;
  }

  const belumTerpetakan: BerkasBelumTerpetakanGroup[] = Array.from(unmatchedMap.entries())
    .map(([pairKey, v]) => ({ pairKey, ...v }))
    .sort((a, b) => b.jumlah - a.jumlah || a.kecamatan.localeCompare(b.kecamatan, 'id'));

  return {
    totalBerkas: daftarBerkas.length,
    totalTerpetakan,
    totalBelumTerpetakan,
    totalDesaResmi,
    desaBerberkas,
    kecamatanBerberkas,
    perDesa,
    perKecamatan,
    daftarDesa,
    daftarKecamatan,
    belumTerpetakan,
  };
}

export function ambilNilaiMetrik(
  agg: AgregasiWilayahSpasial | undefined,
  metrik: MetrikPeta
): number {
  if (!agg) return 0;
  switch (metrik) {
    case 'total':
      return agg.total;
    case 'aktif':
      return agg.aktif;
    case 'belumSetorPU':
      return agg.belumSetorPU;
    case 'lebih14':
      return agg.lebih14;
    case 'persenTuntas':
      return agg.total > 0 ? agg.persenTuntas : -1; // -1 menandakan desa tanpa berkas
    case 'anomali':
      return agg.anomali;
  }
}

export interface ChoroplethBin {
  index: number;
  min: number;
  max: number;
  label: string;
  colorLight: string;
  colorDark: string;
}

export interface SkalaChoropleth {
  bins: ChoroplethBin[];
  zeroColorLight: string;
  zeroColorDark: string;
  classify: (agg: AgregasiWilayahSpasial | undefined) => number; // -1 = kosong/0, 0..4 = bin index
}

/**
 * Menghitung 5 kelas warna choropleth adaptif (quantile untuk hitungan agar distribusi skewed
 * terbaca jelas, serta 5 rentang tetap 0-100% untuk Persentase Tuntas).
 */
export function hitungSkalaChoropleth(
  items: AgregasiWilayahSpasial[],
  metrik: MetrikPeta
): SkalaChoropleth {
  const cfg = getMetrikPetaConfig(metrik);
  const zeroColorLight = '#EEF2F7';
  const zeroColorDark = '#111A30';

  if (metrik === 'persenTuntas') {
    const ranges: [number, number, string][] = [
      [0, 20, '0–20%'],
      [21, 40, '21–40%'],
      [41, 60, '41–60%'],
      [61, 80, '61–80%'],
      [81, 100, '81–100%'],
    ];
    const bins: ChoroplethBin[] = ranges.map(([min, max, label], idx) => ({
      index: idx,
      min,
      max,
      label,
      colorLight: cfg.paletteLight[idx],
      colorDark: cfg.paletteDark[idx],
    }));
    return {
      bins,
      zeroColorLight,
      zeroColorDark,
      classify: (agg) => {
        if (!agg || agg.total === 0) return -1;
        const p = agg.persenTuntas;
        if (p <= 20) return 0;
        if (p <= 40) return 1;
        if (p <= 60) return 2;
        if (p <= 80) return 3;
        return 4;
      },
    };
  }

  const positive = items
    .filter((it) => !it.isKawasanHutan)
    .map((it) => ambilNilaiMetrik(it, metrik))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  if (positive.length === 0) {
    const bins: ChoroplethBin[] = [1, 2, 3, 4, 5].map((n, idx) => ({
      index: idx,
      min: n,
      max: n,
      label: `${n}`,
      colorLight: cfg.paletteLight[idx],
      colorDark: cfg.paletteDark[idx],
    }));
    return {
      bins,
      zeroColorLight,
      zeroColorDark,
      classify: () => -1,
    };
  }

  const maxVal = positive[positive.length - 1];
  const minVal = positive[0];

  // Bangun 4 batas atas quantile yang unik dan terurut (atau linier bila rentang sangat kecil)
  const rawCuts: number[] = [];
  if (maxVal - minVal < 5) {
    const step = Math.max(1, Math.ceil((maxVal - minVal + 1) / 5));
    for (let i = 1; i <= 4; i++) {
      rawCuts.push(Math.min(maxVal, minVal + step * i - 1));
    }
  } else {
    for (const q of [0.22, 0.45, 0.7, 0.9]) {
      const idx = Math.min(positive.length - 1, Math.floor(positive.length * q));
      rawCuts.push(positive[idx]);
    }
  }

  // Pastikan batas naik monoton tanpa rentang terbalik
  const thresholds: number[] = [];
  let prev = 0;
  for (const c of rawCuts) {
    const val = Math.max(prev + 1, Math.min(maxVal, c));
    if (val < maxVal && thresholds.length < 4) {
      thresholds.push(val);
      prev = val;
    }
  }
  thresholds.push(maxVal);

  // Petakan bin dinamis ke gradasi palet 5-warna secara merata
  const totalBins = thresholds.length;
  const bins: ChoroplethBin[] = thresholds.map((hi, idx) => {
    const lo = idx === 0 ? 1 : thresholds[idx - 1] + 1;
    const paletteIdx =
      totalBins === 1
        ? 3
        : Math.round((idx / (totalBins - 1)) * (cfg.paletteLight.length - 1));
    const label =
      lo === hi
        ? lo.toLocaleString('id-ID')
        : `${lo.toLocaleString('id-ID')}–${hi.toLocaleString('id-ID')}`;
    return {
      index: idx,
      min: lo,
      max: hi,
      label,
      colorLight: cfg.paletteLight[paletteIdx],
      colorDark: cfg.paletteDark[paletteIdx],
    };
  });

  return {
    bins,
    zeroColorLight,
    zeroColorDark,
    classify: (agg) => {
      const v = ambilNilaiMetrik(agg, metrik);
      if (v <= 0) return -1;
      for (let i = 0; i < bins.length; i++) {
        if (v <= bins[i].max) return i;
      }
      return bins.length - 1;
    },
  };
}
