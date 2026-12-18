import {
  BULAN_ID,
  BULAN_PANJANG,
  KODE_NON_PETUGAS,
  OPNAME_DUPLIKAT,
  PERMOHONAN_LOKET_SET,
  STATUS_STANDAR_LIST,
  STATUS_TUNTAS_SET,
} from '@/data/constants';
import type {
  AliasPetugas,
  AnalisisBerkasGanda,
  AnalisisKondisiBerkas,
  AnomaliJanggalTemuan,
  BerkasRecord,
  DuplikatTemuan,
  FilterVerifikasiKorsub,
  KemunculanGandaItem,
  KondisiBerkasDetail,
  KondisiFaktaItem,
  KondisiTone,
  LangkahTahapOpname,
  PemetaanStatus,
  PratinjauImport,
  RingkasanFilterKorsub,
  StatistikData,
  TahapanBerkas,
  UrutanBerkas,
} from '@/types/simon';

export interface AturanPemetaanContext {
  tabelPemetaanStatus: PemetaanStatus[];
  tabelNamaPetugas: AliasPetugas[];
  petugasDikenal: Set<string>;
}

export function adalahStatusTuntas(statusStandar: string): boolean {
  return STATUS_TUNTAS_SET.has(statusStandar);
}

export function adalahTuntasSpp(statusStandar: string): boolean {
  return (
    statusStandar === 'LOKET' ||
    statusStandar === 'PHP' ||
    statusStandar === 'Ditutup'
  );
}

export function adalahBelumSetorPU(b: BerkasRecord): boolean {
  return Boolean(b.tglSPKISO) && !b.tglSetorPUISO && !adalahTuntasSpp(b.statusStandar);
}

export function adalahProsesPG(b: BerkasRecord): boolean {
  return (
    Boolean(normalisasiNamaTeks(b.namaPG || '')) &&
    !b.tglSetorPUISO &&
    !b.korsubTematikISO &&
    !b.korsubSurveiISO &&
    !b.kasiISO &&
    !adalahTuntasSpp(b.statusStandar)
  );
}

export function adalahAntreKorsub(b: BerkasRecord): boolean {
  return (
    Boolean(b.tglSetorPUISO) &&
    !b.korsubTematikISO &&
    !b.korsubSurveiISO &&
    !adalahTuntasSpp(b.statusStandar)
  );
}

export function adalahVerifikasiKorsub(b: BerkasRecord): boolean {
  return Boolean(
    String(b.korsubTematikISO || '').trim() || String(b.korsubSurveiISO || '').trim()
  );
}

export function adalahAntreKasi(b: BerkasRecord): boolean {
  return (
    Boolean(b.korsubTematikISO || b.korsubSurveiISO) &&
    !b.kasiISO &&
    !adalahTuntasSpp(b.statusStandar)
  );
}

const REGEX_PAK_HARI_PURWANTO =
  /^(?:(?:P|PK|PAK|BPK)(?:\.\s*|\s+))?HARI(?:\s+PURWANTO(?:[.,\s].*)?)?$/;
const REGEX_SP_BA = /^SP[\s./-]*BA$/;

export function adalahSiapKirim(b: BerkasRecord): boolean {
  if (adalahTuntasSpp(b.statusStandar)) return false;
  const statusNorm = normalisasiNamaTeks(b.statusStandar || '');
  const posisiNorm = normalisasiNamaTeks(b.posisiAsli || '');
  const petugasNorm = normalisasiNamaTeks(b.petugas || '');

  const adalahPakHari =
    REGEX_PAK_HARI_PURWANTO.test(petugasNorm) ||
    REGEX_PAK_HARI_PURWANTO.test(posisiNorm);
  const adalahSpBa =
    statusNorm === 'SP BA' ||
    REGEX_SP_BA.test(statusNorm) ||
    REGEX_SP_BA.test(posisiNorm);
  const adalah307 = statusNorm === '307' || posisiNorm === '307';

  return adalahPakHari || adalahSpBa || adalah307;
}

export function adalahKasiBelumSelesai(b: BerkasRecord): boolean {
  return adalahSiapKirim(b);
}

export const LABEL_FILTER_KORSUB: Record<FilterVerifikasiKorsub, string> = {
  ALL: 'Semua Verifikasi KORSUB',
  TEMATIK: 'Korsub Tematik',
  SURVEI: 'Korsub Survei',
};

export function cocokFilterVerifikasiKorsub(b: BerkasRecord, filter: string): boolean {
  if (!filter || filter === 'ALL') return true;
  const adaTematik = Boolean(String(b.korsubTematikISO || '').trim());
  const adaSurvei = Boolean(String(b.korsubSurveiISO || '').trim());
  switch (filter) {
    case 'TEMATIK':
      return adaTematik;
    case 'SURVEI':
      return adaSurvei;
    default:
      return true;
  }
}

export function hitungRingkasanFilterKorsub(
  daftarBerkas: BerkasRecord[]
): RingkasanFilterKorsub {
  let tematik = 0;
  let survei = 0;

  for (const b of daftarBerkas) {
    if (String(b.korsubTematikISO || '').trim()) tematik += 1;
    if (String(b.korsubSurveiISO || '').trim()) survei += 1;
  }

  return {
    tematik,
    survei,
  };
}

export function bersihkanNilaiExcel(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    return Number.isInteger(val) ? String(val) : String(val);
  }
  let s = String(val).trim();
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
  return s;
}

export function normalisasiKecamatan(kecRaw: unknown): string {
  const s = bersihkanNilaiExcel(kecRaw).trim().toUpperCase().replace(/\s+/g, '');
  return s || '-';
}

export function normalisasiNamaTeks(teks: unknown): string {
  return bersihkanNilaiExcel(teks).trim().replace(/\s+/g, ' ').toUpperCase();
}

export function adalahNilaiErrorExcel(s: unknown): boolean {
  return /^#(VALUE!|REF!|N\/A|DIV\/0!|NAME\?|NULL!|NUM!)$/i.test(String(s || '').trim());
}

export function selesaikanStatusBerdasarkanPermohonan(statusDasar: string, permohonan: string): string {
  if (
    statusDasar === 'LOKET' ||
    statusDasar === 'Di Loket' ||
    statusDasar === 'PHP' ||
    statusDasar === 'Selesai' ||
    statusDasar === 'Selesai PHP'
  ) {
    const permNorm = normalisasiNamaTeks(permohonan || '');
    return PERMOHONAN_LOKET_SET.has(permNorm) ? 'LOKET' : 'PHP';
  }
  return statusDasar;
}

export function terapkanAliasPetugas(namaRaw: string, tabelNamaPetugas: AliasPetugas[]): string {
  const norm = normalisasiNamaTeks(namaRaw);
  if (!norm) return '';
  const alias = tabelNamaPetugas.find((a) => normalisasiNamaTeks(a.mentah) === norm);
  return alias ? normalisasiNamaTeks(alias.standar) : norm;
}

export function petakanPosisiKeStatus(
  posisiRaw: string,
  permohonanRaw: string | undefined,
  ctx: AturanPemetaanContext
): { statusStandar: string; petugas: string; adalahNamaPetugasBaru: boolean } {
  const asliTrim = bersihkanNilaiExcel(posisiRaw).trim();
  const norm = normalisasiNamaTeks(asliTrim);
  if (!norm) {
    return { statusStandar: 'Lainnya', petugas: '-', adalahNamaPetugasBaru: false };
  }

  const aturan = ctx.tabelPemetaanStatus.find((m) => normalisasiNamaTeks(m.kodeExcel) === norm);
  if (aturan) {
    const statusStandar =
      permohonanRaw !== undefined
        ? selesaikanStatusBerdasarkanPermohonan(aturan.statusStandar, permohonanRaw)
        : aturan.statusStandar;
    return {
      statusStandar,
      petugas: statusStandar === 'Diproses SPP' ? terapkanAliasPetugas(norm, ctx.tabelNamaPetugas) : '-',
      adalahNamaPetugasBaru: false,
    };
  }

  if (KODE_NON_PETUGAS.has(norm) || /^ALIH\s*MEDIA\b/.test(norm)) {
    return { statusStandar: 'Lainnya', petugas: '-', adalahNamaPetugasBaru: false };
  }

  const petugasStandar = terapkanAliasPetugas(norm, ctx.tabelNamaPetugas);
  const sudahDikenal =
    ctx.petugasDikenal.has(norm) ||
    ctx.petugasDikenal.has(petugasStandar) ||
    ctx.tabelNamaPetugas.some(
      (a) =>
        normalisasiNamaTeks(a.mentah) === norm || normalisasiNamaTeks(a.standar) === petugasStandar
    );

  return {
    statusStandar: 'Diproses SPP',
    petugas: petugasStandar,
    adalahNamaPetugasBaru: !sudahDikenal,
  };
}

export function adalahTanggalISOValid(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

export function adalahBulanTahunValid(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(val);
}

export function formatBulanTahunTeks(ym: string | null | undefined, pendek = false): string {
  if (!adalahBulanTahunValid(ym)) return '';
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  const nama = pendek ? BULAN_ID[idx] : BULAN_PANJANG[idx];
  return nama ? `${nama} ${y}` : ym;
}

export function normalisasiRentangBulan(dari: string, sampai: string): [string, string] {
  const d = adalahBulanTahunValid(dari) ? dari : '';
  const s = adalahBulanTahunValid(sampai) ? sampai : '';
  if (d && s && d > s) return [s, d];
  return [d, s];
}

export function formatRentangBulanTeks(dari: string, sampai: string, pendek = false): string {
  const [d, s] = normalisasiRentangBulan(dari, sampai);
  if (d && s) {
    if (d === s) return formatBulanTahunTeks(d, pendek);
    return `${formatBulanTahunTeks(d, pendek)} – ${formatBulanTahunTeks(s, pendek)}`;
  }
  if (d) return `Mulai ${formatBulanTahunTeks(d, pendek)}`;
  if (s) return `s.d. ${formatBulanTahunTeks(s, pendek)}`;
  return '';
}

export function cocokRentangBulan(
  iso: string | null | undefined,
  dari: string,
  sampai: string
): boolean {
  const [d, s] = normalisasiRentangBulan(dari, sampai);
  if (!d && !s) return true;
  if (!adalahTanggalISOValid(iso)) return false;
  const ym = iso.slice(0, 7);
  if (d && ym < d) return false;
  if (s && ym > s) return false;
  return true;
}

export function formatTanggalTeks(val: string | null | undefined): string {
  if (!val) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
  if (!m) return String(val);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (mo < 0 || mo > 11) return String(val);
  return `${String(d).padStart(2, '0')}/${String(mo + 1).padStart(2, '0')}/${y}`;
}

export function formatTanggalExport(val: string | null | undefined): string {
  if (!val) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
  if (!m) return String(val);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function tanggalHariIniISO(): string {
  const s = new Date();
  return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
}

export function isoKeDdMmYyyy(iso: string | null | undefined): string {
  if (!adalahTanggalISOValid(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function parseInputTanggalFleksibel(teks: string): string {
  const s = String(teks || '').trim();
  if (!s) return '';
  let y = 0;
  let m = 0;
  let d = 0;
  let match = /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/.exec(s);
  if (match) {
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
  } else {
    match = /^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/.exec(s);
    if (!match) return '';
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  }
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseTanggalExcelAtauTeks(rawVal: unknown): {
  iso: string | null;
  teks: string;
  janggal: boolean;
  alasan: string;
} {
  const batasTahunMaks = new Date().getFullYear();
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return { iso: null, teks: '-', janggal: false, alasan: '' };
  }

  if (typeof rawVal === 'number' || /^\d+(\.\d+)?$/.test(String(rawVal).trim())) {
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 36526 || num > 55153) {
      return {
        iso: null,
        teks: String(rawVal),
        janggal: true,
        alasan: `Angka tanggal Excel tidak wajar (${rawVal})`,
      };
    }
    const utcMs = Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000;
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    const janggal = y < 2015 || y > batasTahunMaks;
    return {
      iso,
      teks: formatTanggalTeks(iso),
      janggal,
      alasan: janggal ? `Tahun tanggal janggal (${y})` : '',
    };
  }

  const str = String(rawVal).trim();
  if (adalahNilaiErrorExcel(str)) {
    return { iso: null, teks: str, janggal: true, alasan: `Nilai tanggal error (${str})` };
  }

  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const iso = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const janggal = y < 2015 || y > batasTahunMaks;
      return {
        iso,
        teks: formatTanggalTeks(iso),
        janggal,
        alasan: janggal ? `Tahun tanggal janggal (${y})` : '',
      };
    }
  }

  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(str);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (m[3].length === 2) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const iso = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const janggal = y < 2015 || y > batasTahunMaks;
      return {
        iso,
        teks: formatTanggalTeks(iso),
        janggal,
        alasan: janggal ? `Tahun tanggal janggal (${y})` : '',
      };
    }
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const mo = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    const iso = `${y}-${mo}-${d}`;
    const janggal = y < 2015 || y > batasTahunMaks;
    return {
      iso,
      teks: formatTanggalTeks(iso),
      janggal,
      alasan: janggal ? `Tahun tanggal janggal (${y})` : '',
    };
  }

  return { iso: null, teks: str, janggal: true, alasan: `Format tanggal tidak dikenali (${str})` };
}

export function hitungLamaHari(tanggalISO: string | null | undefined): number | null {
  if (!adalahTanggalISOValid(tanggalISO)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalISO);
  if (!m) return null;
  const tgl = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(tgl.getTime())) return null;
  const sekarang = new Date();
  const hariIni = new Date(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate());
  return Math.floor((hariIni.getTime() - tgl.getTime()) / 86400000);
}

export function bangunTahapanDariFieldTanggal(
  rec: Partial<BerkasRecord>,
  statusStandar: string,
  petugas: string
): TahapanBerkas[] {
  const tahapan: TahapanBerkas[] = [];
  const cekTambah = (judul: string, val: string | undefined, info: string) => {
    if (!val) return;
    const isoValid = adalahTanggalISOValid(val);
    tahapan.push({
      judul,
      tanggal: isoValid ? formatTanggalTeks(val) : String(val),
      iso: isoValid ? val : '9999-99-99',
      janggal: !isoValid,
      info,
    });
  };

  cekTambah(
    'Surat Perintah Kerja (SPK)',
    rec.tglSPKISO,
    rec.namaPU ? `Petugas ukur: ${rec.namaPU}` : 'SPK diterbitkan'
  );
  cekTambah(
    'Setor Petugas Ukur (PU)',
    rec.tglSetorPUISO,
    rec.namaPG ? `PG/Entry SU: ${rec.namaPG}` : 'Hasil ukur disetor'
  );
  cekTambah('Pemeriksaan Korsub Tematik', rec.korsubTematikISO, 'Verifikasi peta tematik');
  cekTambah('Pemeriksaan Korsub Survei', rec.korsubSurveiISO, 'Verifikasi survei & pengukuran');
  cekTambah('Pemeriksaan & Persetujuan Kasi', rec.kasiISO, 'Pemeriksaan & persetujuan / paraf Kasi');

  tahapan.sort((a, b) => (a.iso || '').localeCompare(b.iso || ''));

  const posVal = rec.tanggalPosisiISO;
  const posValid = adalahTanggalISOValid(posVal);
  tahapan.push({
    judul: `Posisi Terakhir: ${statusStandar} (${rec.posisiAsli || 'Kosong'})`,
    tanggal: posValid ? formatTanggalTeks(posVal) : posVal || '-',
    janggal: posVal ? !posValid : true,
    info:
      statusStandar === 'Diproses SPP'
        ? `Dipegang oleh ${petugas}`
        : `Status di OPNAME: ${rec.posisiAsli || '-'}`,
  });
  return tahapan;
}

export type BerkasInput = Omit<
  BerkasRecord,
  | 'berkas'
  | 'kecamatan'
  | 'statusStandar'
  | 'petugas'
  | 'tanggalPosisiTeks'
  | 'tahunJanggal'
  | 'tanggalJanggal'
  | 'tahapan'
> & {
  berkas?: string;
  kecamatan?: string;
  statusStandar?: string;
  petugas?: string;
  tanggalPosisiTeks?: string;
  tahunJanggal?: boolean;
  tanggalJanggal?: boolean;
  tahapan?: TahapanBerkas[];
};

export function evaluasiBerkasDenganAturan(
  item: BerkasInput,
  ctx: AturanPemetaanContext
): BerkasRecord {
  const hasil = petakanPosisiKeStatus(item.posisiAsli, item.permohonan || '', ctx);
  const posISO = adalahTanggalISOValid(item.tanggalPosisiISO) ? item.tanggalPosisiISO : null;
  const posTeks = posISO
    ? formatTanggalTeks(posISO)
    : item.tanggalPosisiISO || item.tanggalPosisiTeks || '-';
  const berkas = `${item.noBerkas}/${item.tahun}`;

  const batasTahunMaks = new Date().getFullYear();
  const thNum = Number(item.tahun);
  const tahunJanggal =
    !/^\d{4}$/.test(String(item.tahun || '')) || thNum < 2015 || thNum > batasTahunMaks;
  const catatanTahunJanggal = tahunJanggal
    ? item.catatanTahunJanggal || `Tahun tertulis "${item.tahun}" (${berkas}).`
    : '';

  const tanggalJanggal = Boolean(
    !posISO ||
      (item.tglSPKISO && !adalahTanggalISOValid(item.tglSPKISO)) ||
      (item.tglSetorPUISO && !adalahTanggalISOValid(item.tglSetorPUISO)) ||
      (item.korsubTematikISO && !adalahTanggalISOValid(item.korsubTematikISO)) ||
      (item.korsubSurveiISO && !adalahTanggalISOValid(item.korsubSurveiISO)) ||
      (item.kasiISO && !adalahTanggalISOValid(item.kasiISO))
  );

  const noBerkasUkurClean = item.noBerkasUkur ? bersihkanNilaiExcel(item.noBerkasUkur) : '';
  const nonUkurClean = item.nonUkur ? bersihkanNilaiExcel(item.nonUkur) : '';
  const noBerkasUkurFinal = noBerkasUkurClean || (!nonUkurClean ? berkas : '');

  const updated: BerkasRecord = {
    ...item,
    berkas,
    noBerkasUkur: noBerkasUkurFinal,
    nonUkur: nonUkurClean,
    kecamatan: normalisasiKecamatan(item.kecamatanAsli || item.kecamatan),
    statusStandar: hasil.statusStandar,
    petugas: hasil.petugas,
    tanggalPosisiISO: posISO,
    tanggalPosisiTeks: posTeks,
    tahunJanggal,
    catatanTahunJanggal,
    tanggalJanggal,
    catatanTanggalJanggal: tanggalJanggal
      ? item.catatanTanggalJanggal ||
        (!posISO ? 'TANGGAL POSISI kosong atau tidak valid.' : 'Ada kolom tanggal yang tidak valid.')
      : '',
    tahapan: [],
  };
  updated.tahapan = bangunTahapanDariFieldTanggal(updated, hasil.statusStandar, hasil.petugas);
  return updated;
}

export function evaluasiSemuaBerkas(
  list: BerkasRecord[],
  ctx: AturanPemetaanContext
): BerkasRecord[] {
  return list.map((b) => evaluasiBerkasDenganAturan(b, ctx));
}

export function hitungStatistikData(daftarBerkas: BerkasRecord[]): StatistikData {
  const total = daftarBerkas.length;
  const perStatus: Record<string, number> = {};
  STATUS_STANDAR_LIST.forEach((s) => (perStatus[s] = 0));

  let ganda = 0;
  let janggal = 0;
  let lebih14 = 0;
  let tidakDiUnggahan = 0;

  daftarBerkas.forEach((b) => {
    const st = (STATUS_STANDAR_LIST as string[]).includes(b.statusStandar)
      ? b.statusStandar
      : 'Lainnya';
    perStatus[st] += 1;
    if (b.berkasGanda) ganda += 1;
    if (b.tahunJanggal || b.tanggalJanggal) janggal += 1;
    if (b.tidakDiUnggahanTerakhir) tidakDiUnggahan += 1;
    const hari = hitungLamaHari(b.tanggalPosisiISO);
    if (hari !== null && hari > 14 && !adalahStatusTuntas(st)) lebih14 += 1;
  });

  return { total, perStatus, ganda, janggal, lebih14, tidakDiUnggahan };
}

export function formatPersen(bagian: number, total: number): string {
  if (!total) return '0%';
  const pct = (bagian / total) * 100;
  return `${pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1).replace('.', ',')}%`;
}

const GELAR_NAMA_SET = new Set([
  'DRS',
  'DR',
  'DRA',
  'H',
  'HJ',
  'IR',
  'SH',
  'MH',
  'MSI',
  'SE',
  'ST',
  'SPD',
  'CS',
  'QQ',
  'CQ',
  'B',
  'BIN',
  'BINTI',
  'ALM',
]);

function tokenNamaInti(nama: string): string[] {
  return normalisasiNamaTeks(nama)
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !GELAR_NAMA_SET.has(t));
}

function namaBerbedaTotal(a: string, b: string): boolean {
  const ta = tokenNamaInti(a);
  const tb = tokenNamaInti(b);
  if (ta.length === 0 || tb.length === 0) return false;
  const setB = new Set(tb);
  return !ta.some((t) => setB.has(t));
}

function parseKemunculanDariCatatan(berkas: BerkasRecord): KemunculanGandaItem[] {
  const txt = String(berkas.catatanGanda || '');
  const terpilihMatch = /Dipilih Baris (\d+)/i.exec(txt);
  const terpilihRow = terpilihMatch ? Number(terpilihMatch[1]) : 0;
  const items: KemunculanGandaItem[] = [];
  const rx = /Baris (\d+)\s*\(([^,)]+),\s*Posisi:\s*([^)]+)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(txt)) !== null) {
    const rowExcel = Number(m[1]);
    const tglTeks = m[2].trim();
    const posAsli = m[3].trim() === '-' ? '' : m[3].trim();
    const terpilih = rowExcel === terpilihRow;
    items.push({
      rowExcel,
      berkas: berkas.berkas,
      nama: berkas.nama,
      desa: berkas.desa,
      kecamatan: berkas.kecamatan,
      permohonan: berkas.permohonan,
      namaPU: berkas.namaPU,
      namaPG: berkas.namaPG,
      posisiAsli: posAsli,
      tanggalPosisiISO: terpilih ? berkas.tanggalPosisiISO : null,
      tanggalPosisiTeks: tglTeks,
      keterangan: terpilih ? berkas.keterangan : '',
      terpilih,
    });
  }
  return items;
}

export function analisisBerkasGanda(
  berkas: BerkasRecord,
  daftarBerkas: BerkasRecord[] = []
): AnalisisBerkasGanda | null {
  const berkasTerkaitDiDaftar = daftarBerkas.filter(
    (b) =>
      b.id !== berkas.id &&
      b.noBerkas === berkas.noBerkas &&
      b.tahun === berkas.tahun &&
      b.noBerkas !== ''
  );

  if (!berkas.berkasGanda && berkasTerkaitDiDaftar.length === 0) {
    return null;
  }

  let kemunculan: KemunculanGandaItem[] = [];
  if (Array.isArray(berkas.kemunculanGanda) && berkas.kemunculanGanda.length > 0) {
    kemunculan = berkas.kemunculanGanda;
  } else if (berkas.id.startsWith('op-') && OPNAME_DUPLIKAT[berkas.berkas]?.length) {
    kemunculan = OPNAME_DUPLIKAT[berkas.berkas];
  } else if (berkas.catatanGanda) {
    kemunculan = parseKemunculanDariCatatan(berkas);
  }

  const kemunculanUrut = [...kemunculan].sort(
    (a, b) => Number(b.terpilih) - Number(a.terpilih) || a.rowExcel - b.rowExcel
  );

  const uniqNama = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiNamaTeks(k.nama)).filter(Boolean))
  );
  const uniqDesa = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiNamaTeks(k.desa)).filter(Boolean))
  );
  const uniqKec = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiKecamatan(k.kecamatan)).filter((v) => v !== '-'))
  );
  const uniqPerm = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiNamaTeks(k.permohonan)).filter((v) => v && v !== '-'))
  );
  const uniqPos = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiNamaTeks(k.posisiAsli || '(KOSONG)')))
  );
  const uniqTgl = Array.from(
    new Set(kemunculanUrut.map((k) => (k.tanggalPosisiTeks || '-').trim()))
  );
  const uniqPU = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiNamaTeks(k.namaPU)).filter(Boolean))
  );
  const uniqPG = Array.from(
    new Set(kemunculanUrut.map((k) => normalisasiNamaTeks(k.namaPG)).filter(Boolean))
  );

  let adaNamaBedaTotal = false;
  for (let i = 0; i < uniqNama.length; i++) {
    for (let j = i + 1; j < uniqNama.length; j++) {
      if (namaBerbedaTotal(uniqNama[i], uniqNama[j])) {
        adaNamaBedaTotal = true;
      }
    }
  }

  let adaDesaBedaTotal = false;
  for (let i = 0; i < uniqDesa.length; i++) {
    for (let j = i + 1; j < uniqDesa.length; j++) {
      const a = uniqDesa[i];
      const b = uniqDesa[j];
      if (!a.startsWith(b) && !b.startsWith(a)) {
        adaDesaBedaTotal = true;
      }
    }
  }

  const fieldBerbeda = {
    nama: uniqNama.length > 1,
    desa: uniqDesa.length > 1,
    kecamatan: uniqKec.length > 1,
    permohonan: uniqPerm.length > 1,
    posisi: uniqPos.length > 1,
    tanggal: uniqTgl.length > 1,
    pu: uniqPU.length > 1,
    pg: uniqPG.length > 1,
  };

  const perbedaanBidang: string[] = [];
  const alasanDetail: string[] = [];

  if (adaNamaBedaTotal) {
    perbedaanBidang.push('Nama Pemohon Berbeda');
    alasanDetail.push(
      `Nama pemohon berbeda antar baris (${uniqNama.join(' vs ')}) — kuat indikasi salah ketik nomor berkas atau dua berkas berbeda memakai nomor yang sama.`
    );
  } else if (fieldBerbeda.nama) {
    perbedaanBidang.push('Variasi Penulisan Nama');
    alasanDetail.push(
      `Terdapat sedikit variasi ejaan nama pemohon (${uniqNama.join(' vs ')}) untuk nomor berkas yang sama.`
    );
  }

  if (adaDesaBedaTotal) {
    perbedaanBidang.push('Desa Berbeda');
    alasanDetail.push(
      `Desa tercatat berbeda antar baris (${uniqDesa.join(' vs ')}) — periksa apakah berkas kolektif/lintas desa atau terjadi kekeliruan nomor berkas.`
    );
  } else if (fieldBerbeda.desa) {
    perbedaanBidang.push('Variasi Nama Desa');
    alasanDetail.push(
      `Penulisan nama desa sedikit berbeda (${uniqDesa.join(' vs ')}), namun masih mengarah ke wilayah yang sama.`
    );
  }

  if (fieldBerbeda.kecamatan) {
    perbedaanBidang.push('Kecamatan Berbeda');
    alasanDetail.push(`Kecamatan berbeda antar baris (${uniqKec.join(' vs ')}).`);
  }
  if (fieldBerbeda.permohonan) {
    perbedaanBidang.push('Permohonan Berbeda');
    alasanDetail.push(`Jenis permohonan berbeda antar baris (${uniqPerm.join(' vs ')}).`);
  }
  if (fieldBerbeda.posisi) {
    perbedaanBidang.push('Posisi / Petugas Berbeda');
    alasanDetail.push(
      `Posisi berkas berbeda (${uniqPos.join(' vs ')}) — umumnya terjadi ketika pembaruan progres/status diinput pada baris baru di sheet OPNAME tanpa menghapus baris lama.`
    );
  }
  if (fieldBerbeda.tanggal) {
    perbedaanBidang.push('Tanggal Posisi Berbeda');
    alasanDetail.push(`Tanggal posisi tercatat berbeda (${uniqTgl.join(' vs ')}).`);
  }
  if (fieldBerbeda.pu) {
    perbedaanBidang.push('Petugas Ukur Berbeda');
    alasanDetail.push(`Nama PU berbeda antar baris (${uniqPU.join(' vs ')}).`);
  }
  if (fieldBerbeda.pg) {
    perbedaanBidang.push('Petugas Gambar Berbeda');
    alasanDetail.push(`Nama PG berbeda antar baris (${uniqPG.join(' vs ')}).`);
  }

  const jumlahMuncul = Math.max(kemunculanUrut.length, berkas.berkasGanda ? 2 : 1);
  let penyebabUtama = '';
  if (adaNamaBedaTotal) {
    penyebabUtama = `Nomor berkas ${berkas.berkas} muncul ${jumlahMuncul} kali di sheet OPNAME dengan Nama Pemohon berbeda. Perlu dicek ulang di Excel apakah ada salah ketik nomor berkas.`;
  } else if (adaDesaBedaTotal) {
    penyebabUtama = `Nomor berkas ${berkas.berkas} muncul ${jumlahMuncul} kali dengan lokasi Desa berbeda (${uniqDesa.join(' & ')}). Kemungkinan berkas kolektif lintas desa atau duplikasi nomor berkas.`;
  } else if (fieldBerbeda.posisi) {
    penyebabUtama = `Nomor berkas ${berkas.berkas} tercatat ${jumlahMuncul} kali pada baris berbeda karena pembaruan status/posisi diinput di baris baru tanpa menghapus baris sebelumnya.`;
  } else if (berkas.berkasGanda) {
    penyebabUtama = `Nomor berkas ${berkas.berkas} terduplikasi ${jumlahMuncul} kali pada sheet OPNAME dengan data hampir identik (indikasi double input di Excel).`;
  } else {
    penyebabUtama = `Nomor berkas ${berkas.noBerkas} juga ditemukan pada berkas lain dengan tahun berbeda di daftar aktif.`;
  }

  if (alasanDetail.length === 0 && berkas.berkasGanda) {
    alasanDetail.push(
      'Seluruh informasi utama (pemohon, wilayah, dan posisi) sama persis pada lebih dari satu baris Excel.'
    );
  }

  const barisTerpilih = kemunculanUrut.find((k) => k.terpilih) || kemunculanUrut[0];
  let alasanDipilih = berkas.catatanGanda || '';
  if (barisTerpilih) {
    alasanDipilih = fieldBerbeda.tanggal
      ? `Sistem otomatis menampilkan Baris ${barisTerpilih.rowExcel} (${barisTerpilih.tanggalPosisiTeks}, Posisi: ${barisTerpilih.posisiAsli || '-'}) karena memiliki Tanggal Posisi paling terbaru.`
      : `Sistem otomatis menampilkan Baris ${barisTerpilih.rowExcel} (${barisTerpilih.tanggalPosisiTeks}, Posisi: ${barisTerpilih.posisiAsli || '-'}) karena berada di urutan baris paling bawah pada sheet OPNAME.`;
  }

  return {
    jumlahMuncul,
    tingkatPerhatian: adaNamaBedaTotal || adaDesaBedaTotal ? 'tinggi' : 'sedang',
    penyebabUtama,
    alasanDetail,
    perbedaanBidang,
    alasanDipilih,
    kemunculan: kemunculanUrut,
    fieldBerbeda,
    berkasTerkaitDiDaftar,
  };
}

function hitungSelisihHariAntarISO(
  dariISO: string | null | undefined,
  sampaiISO: string | null | undefined
): number | null {
  if (!adalahTanggalISOValid(dariISO) || !adalahTanggalISOValid(sampaiISO)) return null;
  const [y1, m1, d1] = dariISO.split('-').map(Number);
  const [y2, m2, d2] = sampaiISO.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  return Math.floor((t2 - t1) / 86400000);
}

export function analisisKondisiBerkas(berkas: BerkasRecord): AnalisisKondisiBerkas {
  const adalahSelesai = berkas.statusStandar === 'LOKET' || berkas.statusStandar === 'PHP';
  const tujuanAkhirDisarankan: 'LOKET' | 'PHP' = PERMOHONAN_LOKET_SET.has(
    normalisasiNamaTeks(berkas.permohonan || '')
  )
    ? 'LOKET'
    : 'PHP';

  const adaSPK = Boolean(berkas.tglSPKISO);
  const adaSetorPU = Boolean(berkas.tglSetorPUISO);
  const adaKorsub = Boolean(berkas.korsubTematikISO || berkas.korsubSurveiISO);
  const tglKorsubTerakhir =
    [berkas.korsubTematikISO, berkas.korsubSurveiISO]
      .filter((v) => adalahTanggalISOValid(v))
      .sort()
      .pop() ||
    berkas.korsubTematikISO ||
    berkas.korsubSurveiISO ||
    '';
  const adaKasi = Boolean(berkas.kasiISO);

  const hariPosisi = hitungLamaHari(berkas.tanggalPosisiISO);
  const kondisiBelumSetorPU = adalahBelumSetorPU(berkas);
  const kondisiProsesPG = adalahProsesPG(berkas);
  const kondisiAntreKorsub = adalahAntreKorsub(berkas);
  const kondisiAntreKasi = adalahAntreKasi(berkas);
  const kondisiKasiBelumSerah = adalahKasiBelumSelesai(berkas);
  const kondisiLebih14 =
    hariPosisi !== null && hariPosisi > 14 && !adalahStatusTuntas(berkas.statusStandar);
  const kondisiJanggal = Boolean(berkas.tahunJanggal || berkas.tanggalJanggal);
  const kondisiTidakDiUnggahan = Boolean(berkas.tidakDiUnggahanTerakhir);

  // Bangun 5 tahapan visual OPNAME
  const langkahTahapan: LangkahTahapOpname[] = [
    {
      nomor: 1,
      label: 'SPK',
      tanggal: adaSPK ? formatTanggalTeks(berkas.tglSPKISO) : '-',
      status: adaSPK ? 'selesai' : adalahSelesai ? 'belum' : 'menunggu',
    },
    {
      nomor: 2,
      label: 'Setor PU',
      tanggal: adaSetorPU ? formatTanggalTeks(berkas.tglSetorPUISO) : '-',
      status: adaSetorPU ? 'selesai' : kondisiBelumSetorPU ? 'menunggu' : 'belum',
    },
    {
      nomor: 3,
      label: 'Korsub',
      tanggal: adaKorsub ? formatTanggalTeks(tglKorsubTerakhir) : '-',
      status: adaKorsub ? 'selesai' : kondisiAntreKorsub ? 'menunggu' : 'belum',
    },
    {
      nomor: 4,
      label: 'Kasi',
      tanggal: adaKasi ? formatTanggalTeks(berkas.kasiISO) : '-',
      status: adaKasi ? 'selesai' : kondisiAntreKasi ? 'menunggu' : 'belum',
    },
    {
      nomor: 5,
      label: tujuanAkhirDisarankan,
      tanggal: adalahSelesai ? berkas.tanggalPosisiTeks || '-' : '-',
      status: adalahSelesai ? 'selesai' : kondisiKasiBelumSerah ? 'menunggu' : 'belum',
    },
  ];

  const daftarTagKondisi: { kode: string; label: string; tone: KondisiTone }[] = [];
  const rincianKondisi: KondisiBerkasDetail[] = [];

  // 1. Tag status umum (Selesai vs Belum Selesai)
  if (adalahSelesai) {
    daftarTagKondisi.push({
      kode: 'SELESAI_LOKET_PHP',
      label: `Selesai (${berkas.statusStandar})`,
      tone: 'emerald',
    });
  } else {
    daftarTagKondisi.push({
      kode: 'BELUM_SELESAI_NON_LOKET_PHP',
      label: `Belum Selesai (${berkas.statusStandar})`,
      tone: 'blue',
    });
  }

  // 2. Kondisi Antrean Tahapan & Tunggakan
  if (kondisiBelumSetorPU) {
    const hariSpk = hitungLamaHari(berkas.tglSPKISO);
    const lewatBatasPU = hariSpk !== null && hariSpk > 10;
    daftarTagKondisi.push({
      kode: 'BELUM_SETOR_PU',
      label: lewatBatasPU ? `Belum Setor PU (${hariSpk} hr)` : 'Belum Setor PU',
      tone: lewatBatasPU ? 'rose' : 'amber',
    });
    const fakta: KondisiFaktaItem[] = [
      { label: 'Tanggal SPK', nilai: formatTanggalTeks(berkas.tglSPKISO) },
      { label: 'Tgl Setor PU', nilai: 'Belum diisi (Kosong)', sorot: 'amber' },
      { label: 'Petugas Ukur (PU)', nilai: berkas.namaPU || 'Belum diisi' },
      {
        label: 'Lama Sejak SPK',
        nilai:
          hariSpk === null
            ? 'Tgl SPK tidak valid'
            : lewatBatasPU
            ? `${hariSpk} hari (+${hariSpk - 10} hr lewat batas 10 hr)`
            : `${hariSpk} hari (batas wajar 10 hari)`,
        sorot: lewatBatasPU ? 'rose' : 'amber',
      },
    ];
    rincianKondisi.push({
      kode: 'BELUM_SETOR_PU',
      judul: 'Antrean Tahap 1 — Belum Setor PU (Sudah SPK)',
      lencana: lewatBatasPU ? `Tunggakan PU > 10 Hari (${hariSpk} hr)` : 'Menunggu Setor Hasil Ukur',
      tone: lewatBatasPU ? 'rose' : 'amber',
      penjelasan: `Berkas ini masuk kondisi Belum Setor PU karena Tanggal SPK sudah terbit (${formatTanggalTeks(
        berkas.tglSPKISO
      )}), tetapi kolom TGL Setor PU masih kosong dan status berkas belum selesai di SPP.`,
      fakta,
      saran: berkas.namaPU
        ? `Koordinasikan jadwal ukur & penyetoran hasil ukur dengan PU ${berkas.namaPU} untuk lokasi ${
            berkas.desa ? `Desa ${berkas.desa}, ` : ''
          }Kec. ${berkas.kecamatan}.`
        : 'Tetapkan/konfirmasi Petugas Ukur (PU) dan pantau penyetoran hasil ukur lapangan.',
    });
  }

  if (kondisiProsesPG) {
    daftarTagKondisi.push({
      kode: 'PROSES_PG',
      label: 'Pemetaan (PG)',
      tone: 'sky',
    });
    rincianKondisi.push({
      kode: 'PROSES_PG',
      judul: 'Antrean Tahap 2 — Pemetaan (PG)',
      lencana: 'Proses PG / Entry SU',
      tone: 'sky',
      penjelasan: `Berkas telah ditetapkan ke Petugas Gambar (${
        berkas.namaPG || '-'
      }) untuk proses pemetaan bidang dan entry Surat Ukur (SU), dan belum masuk tahap Verifikasi KORSUB.`,
      fakta: [
        { label: 'Petugas Gambar (PG)', nilai: berkas.namaPG || '-' },
        {
          label: 'Tanggal SPK',
          nilai: berkas.tglSPKISO ? formatTanggalTeks(berkas.tglSPKISO) : '-',
        },
        { label: 'Tgl Setor PU/PG', nilai: 'Belum diisi (Kosong)', sorot: 'amber' },
      ],
      saran: `Pantau progres pemetaan & entry SU pada PG ${
        berkas.namaPG || '-'
      } agar segera disetor untuk Verifikasi KORSUB.`,
    });
  }

  if (kondisiAntreKorsub) {
    const hariSetor = hitungLamaHari(berkas.tglSetorPUISO);
    const lewatBatasPG = hariSetor !== null && hariSetor > 4;
    daftarTagKondisi.push({
      kode: 'ANTRE_KORSUB',
      label: lewatBatasPG ? `Antre Korsub (${hariSetor} hr)` : 'Antre Korsub',
      tone: lewatBatasPG ? 'rose' : 'sky',
    });
    const fakta: KondisiFaktaItem[] = [
      { label: 'Tgl Setor PU', nilai: formatTanggalTeks(berkas.tglSetorPUISO) },
      { label: 'Korsub Tematik & Survei', nilai: 'Keduanya masih kosong', sorot: 'amber' },
      { label: 'Petugas Gambar (PG)', nilai: berkas.namaPG || 'Belum diisi' },
      {
        label: 'Lama Sejak Setor PU',
        nilai:
          hariSetor === null
            ? 'Tgl setor tidak valid'
            : lewatBatasPG
            ? `${hariSetor} hari (+${hariSetor - 4} hr lewat batas 4 hr PG)`
            : `${hariSetor} hari (batas wajar 4 hari PG)`,
        sorot: lewatBatasPG ? 'rose' : 'blue',
      },
    ];
    rincianKondisi.push({
      kode: 'ANTRE_KORSUB',
      judul: 'Antrean Tahap 3 — Menunggu Verifikasi KORSUB',
      lencana: lewatBatasPG ? `Tunggakan PG > 4 Hari (${hariSetor} hr)` : 'Sudah Setor PU',
      tone: lewatBatasPG ? 'rose' : 'sky',
      penjelasan: `Hasil pengukuran sudah disetor pada ${formatTanggalTeks(
        berkas.tglSetorPUISO
      )}, namun tanggal pemeriksaan Korsub Tematik maupun Korsub Survei belum terisi.`,
      fakta,
      saran: berkas.namaPG
        ? `Periksa progres penggambaran/entry SU pada PG ${berkas.namaPG} agar berkas segera diserahkan ke Korsub.`
        : 'Pastikan hasil ukur sudah masuk proses penggambaran/entry SU dan segera diperiksa Korsub.',
    });
  }

  if (kondisiAntreKasi) {
    const hariKorsub = hitungLamaHari(tglKorsubTerakhir);
    daftarTagKondisi.push({
      kode: 'ANTRE_KASI',
      label: 'Antre Kasi',
      tone: 'indigo',
    });
    const fakta: KondisiFaktaItem[] = [
      {
        label: 'Korsub Tematik',
        nilai: berkas.korsubTematikISO ? formatTanggalTeks(berkas.korsubTematikISO) : '-',
      },
      {
        label: 'Korsub Survei',
        nilai: berkas.korsubSurveiISO ? formatTanggalTeks(berkas.korsubSurveiISO) : '-',
      },
      { label: 'Tanggal Kasi', nilai: 'Belum diisi (Kosong)', sorot: 'amber' },
      {
        label: 'Lama Antre Kasi',
        nilai: hariKorsub !== null ? `${hariKorsub} hari sejak Korsub` : '-',
        sorot: hariKorsub !== null && hariKorsub > 7 ? 'amber' : 'blue',
      },
    ];
    rincianKondisi.push({
      kode: 'ANTRE_KASI',
      judul: 'Antrean Tahap 4 — Menunggu Pemeriksaan & Persetujuan Kasi',
      lencana: hariKorsub !== null ? `Antre ${hariKorsub} hari` : 'Sudah Korsub',
      tone: 'indigo',
      penjelasan: `Berkas sudah melewati pemeriksaan Korsub (${formatTanggalTeks(
        tglKorsubTerakhir
      )}), namun kolom tanggal Kasi belum terisi dan status belum selesai.`,
      fakta,
      saran: `Konfirmasi kelengkapan berkas pada posisi ${
        berkas.posisiAsli || berkas.petugas || '-'
      } untuk dilanjutkan ke pemeriksaan & persetujuan / paraf Kasi.`,
    });
  }

  if (kondisiKasiBelumSerah) {
    const hariKasi = hitungLamaHari(berkas.kasiISO);
    daftarTagKondisi.push({
      kode: 'KASI_BELUM_SELESAI',
      label: 'Siap Kirim',
      tone: 'rose',
    });
    const fakta: KondisiFaktaItem[] = [
      { label: 'Posisi Saat Ini', nilai: `${berkas.statusStandar} (${berkas.posisiAsli || '-'})`, sorot: 'amber' },
      {
        label: 'Tanggal Kasi',
        nilai: adaKasi ? formatTanggalTeks(berkas.kasiISO) : '-',
        sorot: adaKasi ? 'emerald' : undefined,
      },
      { label: 'Target Kirim', nilai: tujuanAkhirDisarankan, sorot: 'blue' },
      {
        label: 'Lama Menunggu',
        nilai:
          hariKasi !== null
            ? `${hariKasi} hari sejak tgl Kasi`
            : hariPosisi !== null
            ? `${hariPosisi} hari sejak tgl Posisi`
            : '-',
        sorot:
          (hariKasi !== null && hariKasi > 3) ||
          (hariKasi === null && hariPosisi !== null && hariPosisi > 3)
            ? 'rose'
            : 'amber',
      },
    ];
    rincianKondisi.push({
      kode: 'KASI_BELUM_SELESAI',
      judul: 'Antrean Tahap 5 — Siap Kirim ke LOKET / PHP',
      lencana:
        hariKasi !== null
          ? `Tertunda ${hariKasi} hari`
          : hariPosisi !== null
          ? `Di posisi ${hariPosisi} hari`
          : 'Siap Kirim',
      tone: 'rose',
      penjelasan: adaKasi
        ? `Berkas berada pada tahap Siap Kirim (${berkas.posisiAsli || berkas.statusStandar}) dan sudah melewati Kasi pada ${formatTanggalTeks(
            berkas.kasiISO
          )}, menunggu pengiriman menuju ${tujuanAkhirDisarankan}.`
        : `Berkas berada pada tahap Siap Kirim (${berkas.posisiAsli || berkas.statusStandar}) dan siap dikirim menuju ${tujuanAkhirDisarankan}.`,
      fakta,
      saran: `Segera kirim berkas ke ${tujuanAkhirDisarankan} dan perbarui kolom Posisi di Kelola Berkas.`,
    });
  }

  // 3. Kondisi Tertahan > 14 Hari
  if (kondisiLebih14 && hariPosisi !== null) {
    const lebihDariBatas = hariPosisi - 14;
    daftarTagKondisi.push({
      kode: 'LEBIH_14_HARI',
      label: `Tertahan ${hariPosisi} Hari`,
      tone: 'amber',
    });
    const saranTertahan = kondisiBelumSetorPU
      ? `Prioritaskan tindak lanjut ke PU ${berkas.namaPU || '-'} untuk penyetoran hasil ukur.`
      : kondisiProsesPG
      ? `Prioritaskan tindak lanjut pemetaan & entry SU pada PG ${berkas.namaPG || '-'}.`
      : kondisiAntreKorsub
      ? `Prioritaskan tindak lanjut ke PG ${berkas.namaPG || '-'} dan Korsub.`
      : kondisiAntreKasi
      ? 'Koordinasikan jadwal pemeriksaan & persetujuan / paraf Kasi agar antrean tidak menumpuk.'
      : kondisiKasiBelumSerah
      ? `Berkas berada di tahap Siap Kirim (${berkas.posisiAsli || berkas.statusStandar}) — segera kirim ke ${tujuanAkhirDisarankan}.`
      : `Periksa hambatan berkas di posisi ${berkas.posisiAsli || berkas.petugas || '-'} (${
          berkas.statusStandar
        }).`;

    rincianKondisi.push({
      kode: 'LEBIH_14_HARI',
      judul: 'Perhatian: Berkas Tertahan > 14 Hari',
      lencana: `${hariPosisi} hari (+${lebihDariBatas} hr lewat batas)`,
      tone: 'amber',
      penjelasan: `Berkas berstatus belum tuntas (${berkas.statusStandar}) dan belum mengalami perubahan posisi selama ${hariPosisi} hari sejak ${berkas.tanggalPosisiTeks} (melewati batas pemantauan 14 hari).`,
      fakta: [
        { label: 'Tanggal Posisi Terakhir', nilai: berkas.tanggalPosisiTeks },
        {
          label: 'Total Lama Tertahan',
          nilai: `${hariPosisi} hari (+${lebihDariBatas} hari)`,
          sorot: 'rose',
        },
        {
          label: 'Tertahan di Posisi',
          nilai:
            berkas.statusStandar === 'Diproses SPP'
              ? `${berkas.petugas} (${berkas.posisiAsli || '-'})`
              : `${berkas.statusStandar} (${berkas.posisiAsli || '-'})`,
          sorot: 'amber',
        },
        { label: 'PU / PG Terkait', nilai: `${berkas.namaPU || '-'} / ${berkas.namaPG || '-'}` },
      ],
      saran: saranTertahan,
    });
  }

  // 4. Kondisi Tahun / Tanggal Janggal (audit per kolom tanggal)
  if (kondisiJanggal) {
    daftarTagKondisi.push({
      kode: 'DATA_JANGGAL',
      label: 'Tahun / Tanggal Janggal',
      tone: 'orange',
    });

    const daftarKolomTanggal: { nama: string; val: string | null | undefined; wajib?: boolean }[] = [
      { nama: 'Tanggal SPK', val: berkas.tglSPKISO },
      { nama: 'Tgl Setor PU', val: berkas.tglSetorPUISO },
      { nama: 'Korsub Tematik', val: berkas.korsubTematikISO },
      { nama: 'Korsub Survei', val: berkas.korsubSurveiISO },
      { nama: 'Tanggal Kasi', val: berkas.kasiISO },
      { nama: 'Tanggal Posisi', val: berkas.tanggalPosisiISO, wajib: true },
    ];

    const faktaJanggal: KondisiFaktaItem[] = [];
    if (berkas.tahunJanggal) {
      faktaJanggal.push({
        label: 'Tahun Berkas',
        nilai: `${berkas.tahun} (${berkas.catatanTahunJanggal || 'Di luar rentang wajar'})`,
        sorot: 'rose',
      });
    }

    const batasTahunMaks = new Date().getFullYear();
    daftarKolomTanggal.forEach((kol) => {
      const v = String(kol.val || '').trim();
      if (!v) {
        if (kol.wajib) {
          faktaJanggal.push({
            label: kol.nama,
            nilai: 'Kosong (wajib terisi untuk hitung lama posisi)',
            sorot: 'amber',
          });
        }
        return;
      }
      if (!adalahTanggalISOValid(v)) {
        faktaJanggal.push({
          label: kol.nama,
          nilai: `Format tidak valid: "${v}"`,
          sorot: 'rose',
        });
      } else {
        const th = Number(v.slice(0, 4));
        const selisihHari = hitungLamaHari(v);
        if (th < 2015 || th > batasTahunMaks) {
          faktaJanggal.push({
            label: kol.nama,
            nilai: `${formatTanggalTeks(v)} (tahun ${th} tidak wajar)`,
            sorot: 'rose',
          });
        } else if (selisihHari !== null && selisihHari < 0) {
          faktaJanggal.push({
            label: kol.nama,
            nilai: `${formatTanggalTeks(v)} (${Math.abs(selisihHari)} hari di masa depan)`,
            sorot: 'amber',
          });
        }
      }
    });

    if (berkas.catatanTanggalJanggal) {
      const potongan = berkas.catatanTanggalJanggal
        .split('•')
        .map((s) => s.trim())
        .filter(Boolean);
      potongan.forEach((p, idx) => {
        const sudahAda = faktaJanggal.some((f) => p.toLowerCase().includes(f.label.toLowerCase()));
        if (!sudahAda) {
          faktaJanggal.push({
            label: `Temuan Tanggal ${idx + 1}`,
            nilai: p,
            sorot: 'rose',
          });
        }
      });
    }

    rincianKondisi.push({
      kode: 'DATA_JANGGAL',
      judul: 'Perhatian: Ditemukan Tahun / Tanggal Janggal',
      lencana: `${Math.max(1, faktaJanggal.length)} temuan`,
      tone: 'orange',
      penjelasan:
        'Sistem mendeteksi angka tanggal Excel tidak wajar, tahun berkas di luar rentang normal, atau kolom tanggal posisi kosong/mendatang. Data tetap dipertahankan agar berkas tidak hilang.',
      fakta:
        faktaJanggal.length > 0
          ? faktaJanggal
          : [
              {
                label: 'Detail Temuan',
                nilai:
                  [berkas.catatanTahunJanggal, berkas.catatanTanggalJanggal]
                    .filter(Boolean)
                    .join(' • ') || 'Ada kolom tanggal kosong atau tidak valid.',
                sorot: 'amber',
              },
            ],
      saran:
        'Periksa kembali sel tahun/tanggal pada sheet OPNAME di Excel atau koreksi langsung lewat menu Kelola Berkas (Admin).',
    });
  }

  // 5. Kondisi Tidak Ada di Unggahan Terakhir
  if (kondisiTidakDiUnggahan) {
    daftarTagKondisi.push({
      kode: 'TIDAK_DI_UNGGAHAN',
      label: 'Tidak di Unggahan Terakhir',
      tone: 'slate',
    });
    rincianKondisi.push({
      kode: 'TIDAK_DI_UNGGAHAN',
      judul: 'Tidak Tercantum di File Impor Terakhir',
      lencana: 'Dipertahankan (Mode Gabung)',
      tone: 'slate',
      penjelasan:
        'Berkas ini tercatat pada data/versi sebelumnya, namun nomor berkasnya tidak lagi ditemukan pada file Excel/CSV yang terakhir diimpor dengan mode Gabung.',
      fakta: [
        { label: 'Posisi Terakhir Tersimpan', nilai: `${berkas.statusStandar} (${berkas.posisiAsli || '-'})` },
        { label: 'Tanggal Posisi Terakhir', nilai: berkas.tanggalPosisiTeks || '-' },
      ],
      saran:
        'Pastikan apakah berkas memang sudah dikeluarkan dari sheet OPNAME atau terlewat saat ekspor Excel terbaru.',
    });
  }

  // 6. Rincian Status Umum (Selesai LOKET/PHP vs Belum Selesai Selain LOKET/PHP)
  if (adalahSelesai) {
    const durasiTotal = hitungSelisihHariAntarISO(berkas.tglSPKISO, berkas.tanggalPosisiISO);
    const alasanRute =
      berkas.statusStandar === 'LOKET'
        ? `Jenis permohonan "${berkas.permohonan}" termasuk layanan pengukuran/pengembalian batas sehingga diarahkan ke LOKET.`
        : `Jenis permohonan "${berkas.permohonan}" diarahkan selesai menuju PHP sesuai aturan pemetaan status.`;

    rincianKondisi.push({
      kode: 'SELESAI_LOKET_PHP',
      judul: `Status Selesai — ${berkas.statusStandar} (LOKET & PHP)`,
      lencana: berkas.statusStandar,
      tone: 'emerald',
      penjelasan: `Berkas ini masuk kategori Selesai (LOKET & PHP) karena posisi terakhir tercatat "${
        berkas.posisiAsli || berkas.statusStandar
      }" pada ${berkas.tanggalPosisiTeks}. ${alasanRute}`,
      fakta: [
        { label: 'Status Akhir', nilai: berkas.statusStandar, sorot: 'emerald' },
        { label: 'Posisi di OPNAME', nilai: berkas.posisiAsli || '-' },
        { label: 'Tanggal Posisi Akhir', nilai: berkas.tanggalPosisiTeks || '-' },
        {
          label: 'Durasi SPK → Akhir',
          nilai:
            durasiTotal !== null && durasiTotal >= 0
              ? `${durasiTotal} hari`
              : adaSPK
              ? 'Tanggal tidak berurutan'
              : 'Tanpa Tgl SPK',
        },
      ],
    });
  } else {
    const tahapMenunggu = kondisiBelumSetorPU
      ? 'Setor Hasil Ukur PU'
      : kondisiAntreKorsub
      ? 'Pemeriksaan Korsub'
      : kondisiAntreKasi
      ? 'Pemeriksaan / Paraf Kasi'
      : kondisiKasiBelumSerah
      ? `Pengiriman ke ${tujuanAkhirDisarankan}`
      : !adaSPK
      ? 'Penerbitan SPK / Verifikasi Berkas'
      : `Penyelesaian menuju ${tujuanAkhirDisarankan}`;

    rincianKondisi.push({
      kode: 'BELUM_SELESAI_NON_LOKET_PHP',
      judul: `Status Belum Selesai — ${berkas.statusStandar}`,
      lencana: 'Selain LOKET & PHP',
      tone: 'blue',
      penjelasan: `Berkas ini masuk kategori Belum Selesai karena statusnya saat ini "${
        berkas.statusStandar
      }" (belum masuk LOKET maupun PHP). Posisi terakhir berada pada "${
        berkas.posisiAsli || '(Kosong)'
      }" sejak ${berkas.tanggalPosisiTeks}.`,
      fakta: [
        { label: 'Status Saat Ini', nilai: berkas.statusStandar, sorot: 'blue' },
        {
          label: 'Posisi / Penanggung Jawab',
          nilai:
            berkas.statusStandar === 'Diproses SPP'
              ? `${berkas.petugas} (${berkas.posisiAsli || '-'})`
              : berkas.posisiAsli || '(Kosong)',
        },
        { label: 'Tahap Berikutnya', nilai: tahapMenunggu, sorot: 'amber' },
        { label: 'Target Serah Akhir', nilai: tujuanAkhirDisarankan },
      ],
    });
  }

  return {
    adalahSelesai,
    tujuanAkhirDisarankan,
    daftarTagKondisi,
    langkahTahapan,
    rincianKondisi,
  };
}

export function formatLabelStatus(status: string): string {
  return status === 'Diproses SPP' ? 'Proses SPP' : status;
}

export function gayaLencanaStatus(status: string): string {
  const map: Record<string, string> = {
    'Diproses SPP':
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/30',
    '307':
      'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-400/30',
    LOKET:
      'bg-[#4C3277]/10 text-[#4C3277] border-[#4C3277]/25 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-400/35',
    PHP: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30',
    'SP BA':
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-400/30',
    Disurati:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/30',
    Bermasalah:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/30',
    Ditutup:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/50 dark:text-slate-300 dark:border-slate-600/60',
    Lainnya:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-400/30',
  };
  return (
    map[status] ||
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/50 dark:text-slate-300 dark:border-slate-600/60'
  );
}

export function teksLencanaPosisi(b: BerkasRecord): string {
  if (b.statusStandar === 'Diproses SPP') {
    return b.posisiAsli || b.petugas || formatLabelStatus(b.statusStandar);
  }
  if (b.statusStandar === 'Lainnya' && b.posisiAsli) {
    return `${b.statusStandar} (${b.posisiAsli})`;
  }
  return b.statusStandar;
}

export function ambilDataSesuaiKartu(
  daftarBerkas: BerkasRecord[],
  kunciKpi: string,
  subFilter = 'SEMUA'
): BerkasRecord[] {
  let basis = daftarBerkas;
  if (kunciKpi === 'SPP') {
    basis = daftarBerkas.filter((b) => b.statusStandar === 'Diproses SPP');
  } else if (kunciKpi === 'DISURATI_TUTUP') {
    basis = daftarBerkas.filter(
      (b) => b.statusStandar === 'Disurati' || b.statusStandar === 'Ditutup'
    );
  } else if (kunciKpi === 'SELESAI_GROUP') {
    basis = daftarBerkas.filter((b) => b.statusStandar === 'LOKET' || b.statusStandar === 'PHP');
  }

  if (subFilter === 'SP_BA_307') {
    return basis.filter(
      (b) => b.statusStandar === 'SP BA' || b.statusStandar === '307'
    );
  }
  if (subFilter === 'MASALAH_LAIN') {
    return basis.filter(
      (b) => b.statusStandar === 'Bermasalah' || b.statusStandar === 'Lainnya'
    );
  }
  if (subFilter === 'AKTIF') {
    return basis.filter((b) => !adalahStatusTuntas(b.statusStandar));
  }
  if (subFilter === 'LEBIH_14') {
    return basis.filter((b) => {
      const h = hitungLamaHari(b.tanggalPosisiISO);
      return h !== null && h > 14 && !adalahStatusTuntas(b.statusStandar);
    });
  }
  if (subFilter !== 'SEMUA' && (STATUS_STANDAR_LIST as string[]).includes(subFilter)) {
    return basis.filter((b) => b.statusStandar === subFilter);
  }
  return basis;
}

export function parseCsvTeks(teks: string): string[][] {
  const barisPertama = teks.split(/\r?\n/)[0] || '';
  let delimiter = ',';
  const jmlKoma = (barisPertama.match(/,/g) || []).length;
  const jmlTitikKoma = (barisPertama.match(/;/g) || []).length;
  const jmlTab = (barisPertama.match(/\t/g) || []).length;
  if (jmlTitikKoma > jmlKoma && jmlTitikKoma >= jmlTab) delimiter = ';';
  else if (jmlTab > jmlKoma && jmlTab > jmlTitikKoma) delimiter = '\t';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const cleanText = teks.replace(/^\uFEFF/, '');
  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export type AnalisisSheetResult =
  | {
      ok: false;
      namaFile: string;
      alasan: string;
      headerDitemukan: string[];
    }
  | {
      ok: true;
      pratinjau: PratinjauImport;
    };

export function analisisMatrixSheet(
  matrix: unknown[][],
  namaFile: string,
  daftarBerkasLama: BerkasRecord[],
  ctx: AturanPemetaanContext
): AnalisisSheetResult {
  if (!Array.isArray(matrix) || matrix.length < 2) {
    return {
      ok: false,
      namaFile,
      alasan: 'File tidak memiliki baris data (minimal 1 header dan 1 baris data).',
      headerDitemukan: [],
    };
  }

  let headerIdx = 0;
  for (let i = 0; i < Math.min(5, matrix.length); i++) {
    const calon = (matrix[i] || []).map((c) => normalisasiNamaTeks(c));
    if (
      (calon.includes('NO BERKAS') && calon.includes('TAHUN')) ||
      (calon.includes('NO BERKAS UKUR') &&
        (calon.includes('TAHUN') || calon.includes('POSISI'))) ||
      (calon.includes('BERKAS') && calon.includes('POSISI')) ||
      ((calon.includes('NO. BERKAS') || calon.includes('NO BERKAS')) && calon.includes('POSISI'))
    ) {
      headerIdx = i;
      break;
    }
  }

  const headerRaw = (matrix[headerIdx] || []).map((h) => String(h || '').trim());
  const headerNorm = headerRaw.map((h) => normalisasiNamaTeks(h));
  const subHeaderNorm = (matrix[headerIdx + 1] || []).map((h) => normalisasiNamaTeks(h));
  const idxBerkasUtama = headerNorm.indexOf('BERKAS');
  const idxNamaUtama =
    headerNorm.indexOf('NAMA PEMOHON') !== -1
      ? headerNorm.indexOf('NAMA PEMOHON')
      : headerNorm.indexOf('NAMA');
  const adalahSubHeader =
    Boolean(matrix[headerIdx + 1]) &&
    (subHeaderNorm.includes('UKUR') ||
      subHeaderNorm.includes('NON UKUR') ||
      subHeaderNorm.includes('NONUKUR') ||
      subHeaderNorm.includes('NO BERKAS UKUR')) &&
    (idxBerkasUtama === -1 || !subHeaderNorm[idxBerkasUtama]) &&
    (idxNamaUtama === -1 || !subHeaderNorm[idxNamaUtama]);

  const cariKolom = (kandidatList: string[], hindariSubUkur = false) => {
    for (const k of kandidatList) {
      const target = normalisasiNamaTeks(k);
      for (let idx = 0; idx < headerNorm.length; idx++) {
        if (headerNorm[idx] !== target) continue;
        if (
          hindariSubUkur &&
          adalahSubHeader &&
          (subHeaderNorm[idx] === 'UKUR' ||
            subHeaderNorm[idx] === 'NON UKUR' ||
            subHeaderNorm[idx] === 'NONUKUR')
        ) {
          continue;
        }
        return idx;
      }
    }
    return -1;
  };
  const cariSubKolom = (kandidatList: string[]) => {
    if (!adalahSubHeader) return -1;
    for (const k of kandidatList) {
      const idx = subHeaderNorm.indexOf(normalisasiNamaTeks(k));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const noBerkasUkurLangsung = cariKolom([
    'NO BERKAS UKUR',
    'NO. BERKAS UKUR',
    'NO BERKAS UKUR DAN NON UKUR',
    'NO BERKAS UKUR / NON UKUR',
    'UKUR',
  ]);
  const nonUkurLangsung = cariKolom([
    'NON UKUR',
    'NONUKUR',
    'NO BERKAS NON UKUR',
    'NO. BERKAS NON UKUR',
    'NO BERKAS NONUKUR',
    'NO. BERKAS NONUKUR',
  ]);

  const colIdx = {
    berkas: cariKolom(['BERKAS']),
    noBerkasUkur:
      noBerkasUkurLangsung !== -1
        ? noBerkasUkurLangsung
        : cariSubKolom(['UKUR', 'NO BERKAS UKUR', 'NO. BERKAS UKUR']),
    nonUkur:
      nonUkurLangsung !== -1
        ? nonUkurLangsung
        : cariSubKolom(['NON UKUR', 'NONUKUR', 'NO BERKAS NON UKUR', 'NO. BERKAS NON UKUR']),
    noBerkas: cariKolom(['NO BERKAS', 'NO. BERKAS'], true),
    tahun: cariKolom(['TAHUN']),
    nama: cariKolom(['NAMA', 'NAMA PEMOHON']),
    permohonan: cariKolom(['PERMOHONAN', 'JENIS PERMOHONAN']),
    posisi: cariKolom(['Posisi', 'POSISI']),
    tanggalPosisi: cariKolom(['TANGGAL POSISI', 'TGL POSISI']),
    desa: cariKolom(['DESA', 'KELURAHAN']),
    kecamatan: cariKolom(['KECAMATAN', 'KEC']),
    keterangan: cariKolom([
      'KENDALA/ KETERANGAN',
      'KENDALA / KETERANGAN',
      'KETERANGAN',
      'KENDALA',
    ]),
    namaPU: cariKolom(['Nama PU', 'NAMA PU']),
    tglSPK: cariKolom(['Tanggal SPK', 'TGL SPK']),
    tglSetorPU: cariKolom([
      'TGL Setor PU',
      'Tanggal Setor PU',
      'TGL Setor PU/PG',
      'Tanggal Setor PU/PG',
      'TGL SETOR PU / PG',
    ]),
    namaPG: cariKolom(['Nama PG dan Entry SU', 'Nama PG']),
    korsubTematik: cariKolom(['Korsub Tematik']),
    korsubSurvei: cariKolom(['Korsub Survei']),
    kasi: cariKolom(['Kasi']),
    alihmediaSU: cariKolom(['ALIHMEDIA SU']),
  };

  const dataStartIdx = adalahSubHeader ? headerIdx + 2 : headerIdx + 1;
  const noBerkasBerisiSlash =
    colIdx.noBerkas !== -1 &&
    matrix
      .slice(dataStartIdx, Math.min(matrix.length, dataStartIdx + 25))
      .some((row) => {
        const v = bersihkanNilaiExcel((row || [])[colIdx.noBerkas]);
        return v.includes('/');
      });

  const hilang: string[] = [];
  const adaBerkasGabung =
    colIdx.berkas !== -1 ||
    colIdx.noBerkasUkur !== -1 ||
    colIdx.nonUkur !== -1 ||
    noBerkasBerisiSlash;
  if (!adaBerkasGabung && colIdx.noBerkas === -1) hilang.push('BERKAS / NO BERKAS');
  if (!adaBerkasGabung && colIdx.tahun === -1) hilang.push('TAHUN');
  if (colIdx.nama === -1) hilang.push('NAMA PEMOHON');
  if (colIdx.permohonan === -1) hilang.push('JENIS PERMOHONAN');
  if (colIdx.posisi === -1) hilang.push('Posisi');
  if (colIdx.tanggalPosisi === -1) hilang.push('TANGGAL POSISI');

  if (hilang.length > 0) {
    return {
      ok: false,
      namaFile,
      alasan: `Kolom wajib berikut tidak ditemukan pada header: ${hilang.join(', ')}.`,
      headerDitemukan: headerRaw.filter(Boolean),
    };
  }

  const batasTahunMaks = new Date().getFullYear();
  let barisKosongDilewati = 0;
  let barisErrorDilewati = 0;
  const petaBerkas = new Map<string, { terpilih: BerkasRecord; kemunculan: BerkasRecord[] }>();
  const daftarDuplikat: DuplikatTemuan[] = [];
  const namaBaruMap = new Map<string, number>();
  const daftarAnomaliJanggal: AnomaliJanggalTemuan[] = [];

  for (let r = dataStartIdx; r < matrix.length; r++) {
    const row = matrix[r] || [];
    if (!row.some((cell) => String(cell ?? '').trim() !== '')) {
      barisKosongDilewati++;
      continue;
    }

    const ukurRaw = colIdx.noBerkasUkur !== -1 ? bersihkanNilaiExcel(row[colIdx.noBerkasUkur]) : '';
    const nonUkurRaw = colIdx.nonUkur !== -1 ? bersihkanNilaiExcel(row[colIdx.nonUkur]) : '';
    let noBerkasRaw = colIdx.noBerkas !== -1 ? bersihkanNilaiExcel(row[colIdx.noBerkas]) : '';
    let tahunRaw = colIdx.tahun !== -1 ? bersihkanNilaiExcel(row[colIdx.tahun]) : '';

    if (noBerkasRaw.includes('/')) {
      if (adalahNilaiErrorExcel(noBerkasRaw)) {
        barisErrorDilewati++;
        continue;
      }
      const parts = noBerkasRaw.split('/');
      noBerkasRaw = parts[0].trim();
      if (!tahunRaw) tahunRaw = parts.slice(1).join('/').trim();
    }

    const sumberGabung = [
      colIdx.berkas !== -1 ? bersihkanNilaiExcel(row[colIdx.berkas]) : '',
      ukurRaw,
      nonUkurRaw,
    ].find((s) => Boolean(s)) || '';

    if ((!noBerkasRaw || !tahunRaw) && sumberGabung) {
      if (adalahNilaiErrorExcel(sumberGabung)) {
        barisErrorDilewati++;
        continue;
      }
      if (sumberGabung.includes('/')) {
        const parts = sumberGabung.split('/');
        if (!noBerkasRaw) noBerkasRaw = parts[0].trim();
        if (!tahunRaw) tahunRaw = parts.slice(1).join('/').trim();
      } else if (!noBerkasRaw) {
        noBerkasRaw = sumberGabung;
      }
    }
    const namaRaw = bersihkanNilaiExcel(row[colIdx.nama]);
    const permRaw = bersihkanNilaiExcel(row[colIdx.permohonan]);
    const posisiRaw = bersihkanNilaiExcel(row[colIdx.posisi]);

    if (
      adalahNilaiErrorExcel(noBerkasRaw) ||
      adalahNilaiErrorExcel(tahunRaw) ||
      adalahNilaiErrorExcel(ukurRaw) ||
      adalahNilaiErrorExcel(nonUkurRaw) ||
      adalahNilaiErrorExcel(namaRaw) ||
      adalahNilaiErrorExcel(posisiRaw)
    ) {
      barisErrorDilewati++;
      continue;
    }
    if (!noBerkasRaw && !namaRaw) {
      barisKosongDilewati++;
      continue;
    }

    const noBerkas = noBerkasRaw || '-';
    const tahun = tahunRaw || '-';
    const kunci = `${noBerkas}/${tahun}`;
    const formatNomorKolom = (valRaw: string) => {
      const clean = bersihkanNilaiExcel(valRaw);
      if (!clean) return '';
      if (clean.includes('/')) return clean;
      if (/^\d{4}$/.test(tahun) && normalisasiNamaTeks(clean) === normalisasiNamaTeks(noBerkas)) {
        return kunci;
      }
      return clean;
    };

    const penandaNonUkur = new Set(['YA', 'NON UKUR', 'NONUKUR', 'V', 'X', '1', 'TRUE']);
    let noBerkasUkurFinal = '';
    let nonUkurFinal = '';
    if (ukurRaw || nonUkurRaw) {
      const nonUkurNorm = normalisasiNamaTeks(nonUkurRaw);
      if (colIdx.noBerkasUkur === -1 && nonUkurRaw) {
        // Sheet OPNAME standar (NO BERKAS + TAHUN) dengan kolom tambahan NON UKUR
        if (
          penandaNonUkur.has(nonUkurNorm) ||
          nonUkurNorm === normalisasiNamaTeks(noBerkas) ||
          nonUkurNorm === normalisasiNamaTeks(kunci)
        ) {
          noBerkasUkurFinal = '';
          nonUkurFinal = kunci;
        } else {
          noBerkasUkurFinal = noBerkasRaw ? kunci : '';
          nonUkurFinal = formatNomorKolom(nonUkurRaw);
        }
      } else {
        noBerkasUkurFinal = formatNomorKolom(ukurRaw);
        nonUkurFinal = formatNomorKolom(nonUkurRaw);
      }
    } else {
      // Data OPNAME standar tanpa kolom Non Ukur -> masuk ke No. Berkas (Ukur)
      noBerkasUkurFinal = kunci;
      nonUkurFinal = '';
    }
    const tahunNum = Number(tahun);
    const tahunJanggal = !/^\d{4}$/.test(tahun) || tahunNum < 2015 || tahunNum > batasTahunMaks;
    const catatanTahunJanggal = tahunJanggal
      ? `Tahun tertulis "${tahun}" (${kunci}). Tetap diimpor dengan tanda.`
      : '';

    const parseColTgl = (idx: number) =>
      idx !== -1
        ? parseTanggalExcelAtauTeks(row[idx])
        : { iso: null, teks: '', janggal: false, alasan: '' };
    const tglSPK = parseColTgl(colIdx.tglSPK);
    const tglSetor = parseColTgl(colIdx.tglSetorPU);
    const tglKT = parseColTgl(colIdx.korsubTematik);
    const tglKS = parseColTgl(colIdx.korsubSurvei);
    const tglKasi = parseColTgl(colIdx.kasi);
    const tglPosisi = parseColTgl(colIdx.tanggalPosisi);

    const pemetaan = petakanPosisiKeStatus(posisiRaw, undefined, ctx);
    if (pemetaan.adalahNamaPetugasBaru) {
      const normPosisi = normalisasiNamaTeks(posisiRaw);
      namaBaruMap.set(normPosisi, (namaBaruMap.get(normPosisi) || 0) + 1);
    }

    const catTanggalJanggal: string[] = [];
    if (tglSPK.janggal) catTanggalJanggal.push(`Tanggal SPK: ${tglSPK.alasan}`);
    if (tglSetor.janggal) catTanggalJanggal.push(`TGL Setor PU: ${tglSetor.alasan}`);
    if (tglKT.janggal) catTanggalJanggal.push(`Korsub Tematik: ${tglKT.alasan}`);
    if (tglKS.janggal) catTanggalJanggal.push(`Korsub Survei: ${tglKS.alasan}`);
    if (tglKasi.janggal) catTanggalJanggal.push(`Kasi: ${tglKasi.alasan}`);
    if (tglPosisi.janggal) catTanggalJanggal.push(`TANGGAL POSISI: ${tglPosisi.alasan}`);
    else if (!tglPosisi.iso) catTanggalJanggal.push('TANGGAL POSISI kosong');

    const kecAsli = colIdx.kecamatan !== -1 ? bersihkanNilaiExcel(row[colIdx.kecamatan]) : '';
    const record = evaluasiBerkasDenganAturan(
      {
        id: `imp-${r}-${noBerkas}-${tahun}`,
        rowExcel: r + 1,
        noBerkas,
        tahun,
        noBerkasUkur: noBerkasUkurFinal,
        nonUkur: nonUkurFinal,
        nama: namaRaw || '(Tanpa Nama)',
        desa: colIdx.desa !== -1 ? bersihkanNilaiExcel(row[colIdx.desa]) : '',
        kecamatanAsli: kecAsli,
        permohonan: permRaw || '-',
        namaPU: colIdx.namaPU !== -1 ? bersihkanNilaiExcel(row[colIdx.namaPU]) : '',
        tglSPKISO: tglSPK.iso || (tglSPK.janggal ? tglSPK.teks : ''),
        tglSetorPUISO: tglSetor.iso || (tglSetor.janggal ? tglSetor.teks : ''),
        namaPG: colIdx.namaPG !== -1 ? bersihkanNilaiExcel(row[colIdx.namaPG]) : '',
        korsubTematikISO: tglKT.iso || (tglKT.janggal ? tglKT.teks : ''),
        korsubSurveiISO: tglKS.iso || (tglKS.janggal ? tglKS.teks : ''),
        kasiISO: tglKasi.iso || (tglKasi.janggal ? tglKasi.teks : ''),
        posisiAsli: posisiRaw,
        tanggalPosisiISO: tglPosisi.iso || (tglPosisi.janggal ? tglPosisi.teks : ''),
        keterangan: colIdx.keterangan !== -1 ? bersihkanNilaiExcel(row[colIdx.keterangan]) : '',
        alihmediaSU:
          colIdx.alihmediaSU !== -1 ? normalisasiNamaTeks(row[colIdx.alihmediaSU]) : '',
        catatanTahunJanggal,
        catatanTanggalJanggal: catTanggalJanggal.join(' • '),
        berkasGanda: false,
        catatanGanda: '',
        tidakDiUnggahanTerakhir: false,
      },
      ctx
    );

    if (record.tahunJanggal || record.tanggalJanggal) {
      daftarAnomaliJanggal.push({
        kunci,
        baris: r + 1,
        alasan: [catatanTahunJanggal, record.catatanTanggalJanggal].filter(Boolean).join(' | '),
      });
    }

    if (!petaBerkas.has(kunci)) {
      petaBerkas.set(kunci, { terpilih: record, kemunculan: [record] });
    } else {
      const grup = petaBerkas.get(kunci)!;
      grup.kemunculan.push(record);
      const isoBaru = record.tanggalPosisiISO || '';
      const isoLama = grup.terpilih.tanggalPosisiISO || '';
      if (isoBaru >= isoLama) grup.terpilih = record;
    }
  }

  const hasilBerkas: BerkasRecord[] = [];
  const kunciBaruSet = new Set<string>();
  for (const [kunci, grup] of Array.from(petaBerkas.entries())) {
    kunciBaruSet.add(kunci);
    const rec = grup.terpilih;
    if (grup.kemunculan.length > 1) {
      rec.berkasGanda = true;
      const ringkasMuncul = grup.kemunculan
        .map((m) => `Baris ${m.rowExcel} (${m.tanggalPosisiTeks}, Posisi: ${m.posisiAsli || '-'})`)
        .join('; ');
      rec.catatanGanda = `Muncul ${grup.kemunculan.length}x: ${ringkasMuncul}. Dipilih Baris ${rec.rowExcel} (${rec.tanggalPosisiTeks}).`;
      rec.kemunculanGanda = grup.kemunculan.map((m) => ({
        rowExcel: m.rowExcel || 0,
        berkas: m.berkas,
        nama: m.nama,
        desa: m.desa,
        kecamatan: m.kecamatan,
        kecamatanAsli: m.kecamatanAsli,
        permohonan: m.permohonan,
        namaPU: m.namaPU,
        namaPG: m.namaPG,
        posisiAsli: m.posisiAsli,
        tanggalPosisiISO: m.tanggalPosisiISO,
        tanggalPosisiTeks: m.tanggalPosisiTeks,
        keterangan: m.keterangan,
        terpilih: m.rowExcel === rec.rowExcel && m.id === rec.id,
      }));
      daftarDuplikat.push({
        kunci,
        jumlah: grup.kemunculan.length,
        terpilihBaris: rec.rowExcel || 0,
        detail: ringkasMuncul,
      });
    }
    hasilBerkas.push(rec);
  }

  const hasilBerkasBaruOnly = [...hasilBerkas];

  const berkasHilang: BerkasRecord[] = [];
  daftarBerkasLama.forEach((bLama) => {
    const k = `${bLama.noBerkas}/${bLama.tahun}`;
    if (!kunciBaruSet.has(k)) {
      const salinan: BerkasRecord = structuredClone(bLama);
      salinan.tidakDiUnggahanTerakhir = true;
      hasilBerkas.push(salinan);
      berkasHilang.push(salinan);
    }
  });

  return {
    ok: true,
    pratinjau: {
      namaFile,
      jumlahValidBaru: petaBerkas.size,
      totalSetelahGabungHilang: hasilBerkas.length,
      barisKosongDilewati,
      barisErrorDilewati,
      daftarDuplikat,
      namaBaruList: Array.from(namaBaruMap.entries()).sort((a, b) => b[1] - a[1]),
      daftarAnomaliJanggal,
      berkasHilangCount: berkasHilang.length,
      hasilBerkasBaruOnly,
      hasilBerkas,
    },
  };
}

export function amanSelCsv(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function eksporKeExcelOpname(
  data: BerkasRecord[],
  bolehLihatKet: boolean
): Promise<number> {
  const headerRow = [
    'NO. BERKAS',
    'NAMA PEMOHON',
    'DESA',
    'KECAMATAN',
    'JENIS PERMOHONAN',
    'Nama PU',
    'Tanggal SPK',
    'TGL Setor PU',
    'Nama PG dan Entry SU',
    'Korsub Tematik',
    'Korsub Survei',
    'Kasi',
    'Posisi',
    'TANGGAL POSISI',
  ];
  if (bolehLihatKet) headerRow.push('KETERANGAN');

  const aoaRows = data.map((b) => {
    const noBerkasVal = b.noBerkasUkur || b.nonUkur || b.berkas;
    const row = [
      noBerkasVal,
      b.nama,
      b.desa || '',
      b.kecamatanAsli || (b.kecamatan === '-' ? '' : b.kecamatan),
      b.permohonan === '-' ? '' : b.permohonan,
      b.namaPU || '',
      formatTanggalExport(b.tglSPKISO),
      formatTanggalExport(b.tglSetorPUISO),
      b.namaPG || '',
      formatTanggalExport(b.korsubTematikISO),
      formatTanggalExport(b.korsubSurveiISO),
      formatTanggalExport(b.kasiISO),
      b.posisiAsli || '',
      formatTanggalExport(b.tanggalPosisiISO),
    ];
    if (bolehLihatKet) row.push(b.keterangan || '');
    return row;
  });

  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet([headerRow, ...aoaRows]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'OPNAME');
  XLSX.writeFile(wb, 'Opname_Berkas_SP_2026_Update.xlsx');
  return data.length;
}

export function urutkanDaftarBerkas(
  list: BerkasRecord[],
  modeUrut: UrutanBerkas
): BerkasRecord[] {
  if (modeUrut === 'DEFAULT' || list.length <= 1) return list;

  const salinan = [...list];
  if (modeUrut === 'TERLAMA_POSISI') {
    return salinan.sort((a, b) => {
      const tuntasA = adalahTuntasSpp(a.statusStandar) ? 1 : 0;
      const tuntasB = adalahTuntasSpp(b.statusStandar) ? 1 : 0;
      if (tuntasA !== tuntasB) return tuntasA - tuntasB;
      const hariA = hitungLamaHari(a.tanggalPosisiISO);
      const hariB = hitungLamaHari(b.tanggalPosisiISO);
      const skorA = hariA === null ? -999999 : hariA;
      const skorB = hariB === null ? -999999 : hariB;
      return skorB - skorA;
    });
  }

  if (modeUrut === 'TGL_POSISI_TERBARU') {
    return salinan.sort((a, b) => {
      const isoA = adalahTanggalISOValid(a.tanggalPosisiISO) ? a.tanggalPosisiISO : '';
      const isoB = adalahTanggalISOValid(b.tanggalPosisiISO) ? b.tanggalPosisiISO : '';
      return isoB.localeCompare(isoA);
    });
  }

  if (modeUrut === 'TGL_POSISI_TERLAMA') {
    return salinan.sort((a, b) => {
      const isoA = adalahTanggalISOValid(a.tanggalPosisiISO) ? a.tanggalPosisiISO : '9999-99-99';
      const isoB = adalahTanggalISOValid(b.tanggalPosisiISO) ? b.tanggalPosisiISO : '9999-99-99';
      return isoA.localeCompare(isoB);
    });
  }

  if (modeUrut === 'TGL_SPK_TERLAMA') {
    return salinan.sort((a, b) => {
      const isoA = adalahTanggalISOValid(a.tglSPKISO) ? a.tglSPKISO : '9999-99-99';
      const isoB = adalahTanggalISOValid(b.tglSPKISO) ? b.tglSPKISO : '9999-99-99';
      return isoA.localeCompare(isoB);
    });
  }

  if (modeUrut === 'NO_BERKAS_ASC') {
    return salinan.sort((a, b) => {
      const strA = String(a.noBerkas || '').trim();
      const strB = String(b.noBerkas || '').trim();
      const noA = strA !== '' ? Number(strA) : Number.NaN;
      const noB = strB !== '' ? Number(strB) : Number.NaN;
      if (Number.isFinite(noA) && Number.isFinite(noB) && noA !== noB) {
        return noA - noB;
      }
      return String(a.berkas).localeCompare(String(b.berkas), 'id');
    });
  }

  if (modeUrut === 'NO_BERKAS_DESC') {
    return salinan.sort((a, b) => {
      const strA = String(a.noBerkas || '').trim();
      const strB = String(b.noBerkas || '').trim();
      const noA = strA !== '' ? Number(strA) : Number.NaN;
      const noB = strB !== '' ? Number(strB) : Number.NaN;
      if (Number.isFinite(noA) && Number.isFinite(noB) && noA !== noB) {
        return noB - noA;
      }
      return String(b.berkas).localeCompare(String(a.berkas), 'id');
    });
  }

  return salinan;
}

export interface RekapPetugasItem {
  nama: string;
  total: number;
  selesai: number;
  aktif: number;
  belumSetor: number;
  tunggakanBatas: number; // >10 hari utk PU, >4 hari utk PG
  persenTuntas: number;
}

export interface RekapPermohonanItem {
  permohonan: string;
  total: number;
  selesai: number;
  aktif: number;
  lebih14: number;
  persenTuntas: number;
}

export interface RekapDesaItem {
  desa: string;
  kecamatan: string;
  total: number;
  selesai: number;
  aktif: number;
  belumSetorPU: number;
  lebih14: number;
  persenTuntas: number;
}

export interface RekapKecamatanItem {
  kecamatan: string;
  jumlahDesa: number;
  total: number;
  selesai: number;
  aktif: number;
  belumSetorPU: number;
  lebih14: number;
  persenTuntas: number;
  desaList: RekapDesaItem[];
}

export interface RekapOpnameRingkasan {
  belumSetorPU: number;
  prosesPG: number;
  antreKorsub: number;
  verifikasiKorsub: number;
  antreKasi: number;
  kasiBelumSelesai: number;
  rekapPU: RekapPetugasItem[];
  rekapPG: RekapPetugasItem[];
  rekapPermohonan: RekapPermohonanItem[];
  rekapKecamatan: RekapKecamatanItem[];
  rekapDesa: RekapDesaItem[];
}

export function hitungRekapOpname(daftarBerkas: BerkasRecord[]): RekapOpnameRingkasan {
  const mapPU = new Map<string, Omit<RekapPetugasItem, 'persenTuntas'>>();
  const mapPG = new Map<string, Omit<RekapPetugasItem, 'persenTuntas'>>();
  const mapPerm = new Map<string, Omit<RekapPermohonanItem, 'persenTuntas'>>();
  const mapKec = new Map<
    string,
    Omit<RekapKecamatanItem, 'persenTuntas' | 'jumlahDesa' | 'desaList'> & {
      desaMap: Map<string, Omit<RekapDesaItem, 'persenTuntas'>>;
    }
  >();

  let belumSetorPU = 0;
  let prosesPG = 0;
  let antreKorsub = 0;
  let verifikasiKorsub = 0;
  let antreKasi = 0;
  let kasiBelumSelesai = 0;

  daftarBerkas.forEach((b) => {
    const tuntas = adalahTuntasSpp(b.statusStandar);
    const adalahUkur = Boolean(b.noBerkasUkur || !b.nonUkur);

    if (adalahBelumSetorPU(b)) belumSetorPU += 1;
    if (adalahProsesPG(b)) prosesPG += 1;
    if (adalahAntreKorsub(b)) antreKorsub += 1;
    if (adalahVerifikasiKorsub(b)) verifikasiKorsub += 1;
    if (adalahAntreKasi(b)) antreKasi += 1;
    if (adalahKasiBelumSelesai(b)) kasiBelumSelesai += 1;

    // Rekap PU (berkas ukur yang memiliki Nama PU)
    const puNorm = normalisasiNamaTeks(b.namaPU || '');
    if (puNorm && adalahUkur) {
      if (!mapPU.has(puNorm)) {
        mapPU.set(puNorm, {
          nama: puNorm,
          total: 0,
          selesai: 0,
          aktif: 0,
          belumSetor: 0,
          tunggakanBatas: 0,
        });
      }
      const row = mapPU.get(puNorm)!;
      row.total += 1;
      if (tuntas) {
        row.selesai += 1;
      } else {
        row.aktif += 1;
        if (!b.tglSetorPUISO) {
          row.belumSetor += 1;
          const hariSpk = hitungLamaHari(b.tglSPKISO || b.tanggalPosisiISO);
          if (hariSpk !== null && hariSpk > 10) {
            row.tunggakanBatas += 1;
          }
        }
      }
    }

    // Rekap PG (berkas yang memiliki Nama PG)
    const pgNorm = normalisasiNamaTeks(b.namaPG || '');
    if (pgNorm) {
      if (!mapPG.has(pgNorm)) {
        mapPG.set(pgNorm, {
          nama: pgNorm,
          total: 0,
          selesai: 0,
          aktif: 0,
          belumSetor: 0,
          tunggakanBatas: 0,
        });
      }
      const row = mapPG.get(pgNorm)!;
      row.total += 1;
      if (tuntas) {
        row.selesai += 1;
      } else {
        row.aktif += 1;
        if (!b.korsubTematikISO && !b.korsubSurveiISO) {
          row.belumSetor += 1;
        }
        const hariPg = hitungLamaHari(b.tglSetorPUISO || b.tanggalPosisiISO);
        if (hariPg !== null && hariPg > 4) {
          row.tunggakanBatas += 1;
        }
      }
    }

    // Rekap Jenis Permohonan
    const perm = normalisasiNamaTeks(b.permohonan || '') || '-';
    if (!mapPerm.has(perm)) {
      mapPerm.set(perm, {
        permohonan: perm,
        total: 0,
        selesai: 0,
        aktif: 0,
        lebih14: 0,
      });
    }
    const pRow = mapPerm.get(perm)!;
    pRow.total += 1;
    const hariPos = hitungLamaHari(b.tanggalPosisiISO);
    const adalahLebih14 = !tuntas && hariPos !== null && hariPos > 14;
    const adalahBelumSetor = adalahBelumSetorPU(b);
    if (tuntas) {
      pRow.selesai += 1;
    } else {
      pRow.aktif += 1;
      if (adalahLebih14) {
        pRow.lebih14 += 1;
      }
    }

    // Rekap Wilayah (Kecamatan & Desa)
    const kecKey = b.kecamatan && b.kecamatan !== '-' ? b.kecamatan : 'TANPA KECAMATAN';
    if (!mapKec.has(kecKey)) {
      mapKec.set(kecKey, {
        kecamatan: kecKey,
        total: 0,
        selesai: 0,
        aktif: 0,
        belumSetorPU: 0,
        lebih14: 0,
        desaMap: new Map(),
      });
    }
    const kRow = mapKec.get(kecKey)!;
    kRow.total += 1;
    if (tuntas) {
      kRow.selesai += 1;
    } else {
      kRow.aktif += 1;
      if (adalahBelumSetor) kRow.belumSetorPU += 1;
      if (adalahLebih14) kRow.lebih14 += 1;
    }

    const desaNorm = normalisasiNamaTeks(b.desa || '') || 'TANPA DESA';
    if (!kRow.desaMap.has(desaNorm)) {
      kRow.desaMap.set(desaNorm, {
        desa: desaNorm,
        kecamatan: kecKey,
        total: 0,
        selesai: 0,
        aktif: 0,
        belumSetorPU: 0,
        lebih14: 0,
      });
    }
    const dRow = kRow.desaMap.get(desaNorm)!;
    dRow.total += 1;
    if (tuntas) {
      dRow.selesai += 1;
    } else {
      dRow.aktif += 1;
      if (adalahBelumSetor) dRow.belumSetorPU += 1;
      if (adalahLebih14) dRow.lebih14 += 1;
    }
  });

  const rekapPU: RekapPetugasItem[] = Array.from(mapPU.values())
    .map((r) => ({
      ...r,
      persenTuntas: r.total ? Math.round((r.selesai / r.total) * 100) : 0,
    }))
    .sort((a, b) => b.belumSetor - a.belumSetor || b.aktif - a.aktif || b.total - a.total);

  const rekapPG: RekapPetugasItem[] = Array.from(mapPG.values())
    .map((r) => ({
      ...r,
      persenTuntas: r.total ? Math.round((r.selesai / r.total) * 100) : 0,
    }))
    .sort((a, b) => b.tunggakanBatas - a.tunggakanBatas || b.aktif - a.aktif || b.total - a.total);

  const rekapPermohonan: RekapPermohonanItem[] = Array.from(mapPerm.values())
    .map((r) => ({
      ...r,
      persenTuntas: r.total ? Math.round((r.selesai / r.total) * 100) : 0,
    }))
    .sort((a, b) => b.aktif - a.aktif || b.total - a.total);

  const semuaDesa: RekapDesaItem[] = [];
  const rekapKecamatan: RekapKecamatanItem[] = Array.from(mapKec.values())
    .map((k) => {
      const desaList: RekapDesaItem[] = Array.from(k.desaMap.values())
        .map((d) => ({
          ...d,
          persenTuntas: d.total ? Math.round((d.selesai / d.total) * 100) : 0,
        }))
        .sort(
          (a, b) =>
            b.belumSetorPU - a.belumSetorPU || b.aktif - a.aktif || b.total - a.total
        );
      semuaDesa.push(...desaList);
      return {
        kecamatan: k.kecamatan,
        jumlahDesa: desaList.length,
        total: k.total,
        selesai: k.selesai,
        aktif: k.aktif,
        belumSetorPU: k.belumSetorPU,
        lebih14: k.lebih14,
        persenTuntas: k.total ? Math.round((k.selesai / k.total) * 100) : 0,
        desaList,
      };
    })
    .sort(
      (a, b) =>
        b.belumSetorPU - a.belumSetorPU || b.aktif - a.aktif || b.total - a.total
    );

  const rekapDesa = semuaDesa.sort(
    (a, b) => b.belumSetorPU - a.belumSetorPU || b.aktif - a.aktif || b.total - a.total
  );

  return {
    belumSetorPU,
    prosesPG,
    antreKorsub,
    verifikasiKorsub,
    antreKasi,
    kasiBelumSelesai,
    rekapPU,
    rekapPG,
    rekapPermohonan,
    rekapKecamatan,
    rekapDesa,
  };
}

export async function eksporRekapMultiSheet(daftarBerkas: BerkasRecord[]): Promise<void> {
  const rekap = hitungRekapOpname(daftarBerkas);
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  // Sheet 1: Rekap PU (Pengganti Live View & Setoran Berkas PU)
  const aoaPU = [
    [
      'No',
      'Nama PU',
      'Total Berkas Ukur',
      'Selesai (LOKET/PHP/Tutup)',
      'Masih Aktif',
      'Belum Setor PU',
      'Tunggakan > 10 Hari',
      '% Tuntas',
    ],
    ...rekap.rekapPU.map((r, i) => [
      i + 1,
      r.nama,
      r.total,
      r.selesai,
      r.aktif,
      r.belumSetor,
      r.tunggakanBatas,
      `${r.persenTuntas}%`,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaPU), 'Rekap PU');

  // Sheet 2: Rekap PG (Pengganti Live View & Setoran Berkas PG)
  const aoaPG = [
    [
      'No',
      'Nama PG',
      'Total Berkas',
      'Selesai (LOKET/PHP/Tutup)',
      'Masih Aktif',
      'Belum Masuk Korsub',
      'Tunggakan > 4 Hari',
      '% Tuntas',
    ],
    ...rekap.rekapPG.map((r, i) => [
      i + 1,
      r.nama,
      r.total,
      r.selesai,
      r.aktif,
      r.belumSetor,
      r.tunggakanBatas,
      `${r.persenTuntas}%`,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaPG), 'Rekap PG');

  // Sheet 3: Rekap Jenis Permohonan (Pengganti Sheet REKAP)
  const aoaPerm = [
    [
      'No',
      'Jenis Permohonan',
      'Total Berkas',
      'Selesai',
      'Tunggakan / Aktif',
      'Tertahan > 14 Hari',
      '% Tuntas',
    ],
    ...rekap.rekapPermohonan.map((r, i) => [
      i + 1,
      r.permohonan,
      r.total,
      r.selesai,
      r.aktif,
      r.lebih14,
      `${r.persenTuntas}%`,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaPerm), 'Rekap Permohonan');

  // Sheet 4: Ringkasan Bottleneck Tahapan
  const aoaTahap = [
    ['Tahapan / Kondisi Antrean', 'Jumlah Berkas Belum Tuntas'],
    ['1. SPK & Pengukuran (PU) — Belum Setor PU', rekap.belumSetorPU],
    ['2. Pemetaan (PG) — Proses PG / Entry SU', rekap.prosesPG],
    ['3. Verifikasi KORSUB — Kolom Korsub Tematik / Survei', rekap.verifikasiKorsub],
    ['4. Pemeriksaan & Persetujuan Kasi — Sudah Korsub, Belum Kasi', rekap.antreKasi],
    ['5. Siap Kirim — Pak Hari Purwanto, SP BA, & 307', rekap.kasiBelumSelesai],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaTahap), 'Antrean Tahapan');

  // Sheet 5: Rekap Wilayah per Kecamatan
  const aoaKec = [
    [
      'No',
      'Kecamatan',
      'Jumlah Desa',
      'Total Berkas',
      'Selesai',
      'Belum Tuntas',
      'Belum Setor PU',
      'Tertahan > 14 Hari',
      '% Tuntas',
    ],
    ...rekap.rekapKecamatan.map((r, i) => [
      i + 1,
      r.kecamatan,
      r.jumlahDesa,
      r.total,
      r.selesai,
      r.aktif,
      r.belumSetorPU,
      r.lebih14,
      `${r.persenTuntas}%`,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaKec), 'Rekap Kecamatan');

  // Sheet 6: Rekap Wilayah per Desa
  const aoaDesa = [
    [
      'No',
      'Desa',
      'Kecamatan',
      'Total Berkas',
      'Selesai',
      'Belum Tuntas',
      'Belum Setor PU',
      'Tertahan > 14 Hari',
      '% Tuntas',
    ],
    ...rekap.rekapDesa.map((r, i) => [
      i + 1,
      r.desa,
      r.kecamatan,
      r.total,
      r.selesai,
      r.aktif,
      r.belumSetorPU,
      r.lebih14,
      `${r.persenTuntas}%`,
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaDesa), 'Rekap Desa');

  XLSX.writeFile(wb, 'Rekap_Tunggakan_OPNAME_SIMON_SPP.xlsx');
}
