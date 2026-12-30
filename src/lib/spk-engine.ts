import {
  DEFAULT_SPK_PEMETAAN_PERMOHONAN,
  DEFAULT_SPK_PEMETAAN_PU,
} from '@/data/constants';
import { formatTanggalTeks, normalisasiNamaTeks } from '@/lib/berkas-engine';
import { normalisasiKunciWilayah } from '@/lib/spatial-engine';
import type {
  DataUkurRawRow,
  SpkCandidateRecord,
  SpkCommitItemInput,
  SpkConfig,
  SpkExistingIndexItem,
  SpkInputMode,
} from '@/types/simon';

const BULAN_MAP: Record<string, number> = {
  JAN: 1,
  JANUARI: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARI: 2,
  FEBR: 2,
  FEBRUARY: 2,
  PEB: 2,
  PEBRUARI: 2,
  MAR: 3,
  MARET: 3,
  MARCH: 3,
  MRT: 3,
  APR: 4,
  APRIL: 4,
  MEI: 5,
  MAY: 5,
  JUN: 6,
  JUNI: 6,
  JUNE: 6,
  JUL: 7,
  JULI: 7,
  JULY: 7,
  AGU: 8,
  AGS: 8,
  AGUST: 8,
  AGUSTUS: 8,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OKT: 10,
  OKTOBER: 10,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOP: 11,
  NOVEMBER: 11,
  NOPEMBER: 11,
  DES: 12,
  DESEMBER: 12,
  DEC: 12,
  DECEMBER: 12,
};

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Mengurai tanggal dari sheet DATA UKUR ke ISO `yyyy-MM-dd` dan format tampilan standar OPNAME `dd/MM/yyyy` (mis. `29/12/2026`).
 * Mendukung serial Excel, ISO, dd/MM/yyyy, teks bulan Indonesia lengkap/singkatan,
 * serta typo lapangan seperti `06April 2026`, `07/ April 2026`, `30April 2026`, `03 J uni 2026`, `24Juni 2026`.
 */
export function parseTanggalIndonesiaFleksibel(rawVal: unknown): {
  iso: string;
  teks: string;
  valid: boolean;
} {
  if (rawVal === null || rawVal === undefined) {
    return { iso: '', teks: '', valid: false };
  }

  const rawStr = String(rawVal).replace(/\u00A0/g, ' ').trim();
  if (!rawStr) {
    return { iso: '', teks: '', valid: false };
  }

  // 1. Angka serial Excel (contoh: 46385 -> 29/12/2026)
  if (/^\d+(\.\d+)?$/.test(rawStr)) {
    const num = Number(rawStr);
    if (Number.isFinite(num) && num >= 36526 && num <= 55153) {
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000;
      const dt = new Date(utcMs);
      const iso = toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      return { iso, teks: formatTanggalTeks(iso), valid: true };
    }
    return { iso: '', teks: rawStr, valid: false };
  }

  // 2. Format ISO yyyy-MM-dd atau yyyy/MM/dd
  let m = /^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/.exec(rawStr);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (isValidCalendarDate(y, mo, d)) {
      const iso = toIsoDate(y, mo, d);
      return { iso, teks: formatTanggalTeks(iso), valid: true };
    }
  }

  // 3. Format numerik dd/MM/yyyy, dd-MM-yyyy, dd.MM.yyyy
  m = /^(\d{1,2})\s*[\/\-\.]\s*(\d{1,2})\s*[\/\-\.]\s*(\d{2,4})$/.exec(rawStr);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (m[3].length === 2) y += 2000;
    if (isValidCalendarDate(y, mo, d)) {
      const iso = toIsoDate(y, mo, d);
      return { iso, teks: formatTanggalTeks(iso), valid: true };
    }
  }

  // 4. Teks bulan Indonesia/Inggris (toleran tanpa spasi, slash, atau spasi nyasar di tengah bulan seperti "03 J uni 2026")
  m = /^(\d{1,2})\s*[\/\-\.,]?\s*([A-Za-z][A-Za-z\s\.]{1,18}?)\s*[\/\-\.,]?\s*(\d{2,4})$/.exec(
    rawStr
  );
  if (m) {
    const d = Number(m[1]);
    const bulanToken = m[2].replace(/[^A-Za-z]/g, '').toUpperCase();
    const mo = BULAN_MAP[bulanToken];
    let y = Number(m[3]);
    if (m[3].length === 2) y += 2000;
    if (mo && isValidCalendarDate(y, mo, d)) {
      const iso = toIsoDate(y, mo, d);
      return { iso, teks: formatTanggalTeks(iso), valid: true };
    }
  }

  return { iso: '', teks: rawStr, valid: false };
}

export function parseNomorBerkasDataUkur(raw: string): {
  noBerkas: string;
  tahun: string;
  kunci: string;
} {
  const clean = String(raw || '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (!clean) return { noBerkas: '', tahun: '', kunci: '' };

  // Format standar: "97301/2026" atau anomali spasi "16023 2026" atau strip "97301-2026"
  const m = /^([A-Za-z0-9.-]+)\s*[\/\-\s]\s*(\d{4})$/.exec(clean);
  if (m) {
    const noBerkas = m[1].trim();
    const tahun = m[2].trim();
    return { noBerkas, tahun, kunci: `${noBerkas}/${tahun}` };
  }

  // Jika hanya ada nomor tanpa tahun
  return { noBerkas: clean, tahun: '', kunci: clean };
}

export interface SpkQueryToken {
  raw: string;
  noBerkas: string;
  tahun: string | null;
  kunci: string | null;
}

/**
 * Mengurai teks daftar nomor berkas SPK yang ditempel Admin (dari WA, Excel, atau catatan).
 */
export function parseDaftarQueryNomorBerkas(teks: string): SpkQueryToken[] {
  const lines = String(teks || '')
    .replace(/\u00A0/g, ' ')
    .split(/\r?\n/);

  const rawTokens: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Jika 1 baris berisi tepat "16023 2026" (nomor + tahun dipisah spasi)
    if (/^\d{1,7}\s+\d{4}$/.test(trimmed)) {
      rawTokens.push(trimmed);
      continue;
    }

    // Pisahkan koma / titik koma / tab / spasi berlebih
    const parts = trimmed
      .split(/[,;\t]+/)
      .flatMap((part) => {
        const p = part.trim();
        if (!p) return [];
        if (/^\d{1,7}\s+\d{4}$/.test(p)) return [p];
        return p.split(/\s+/);
      });

    for (const part of parts) {
      const cleaned = part.replace(/^[•\-*#]+/, '').trim();
      if (cleaned) rawTokens.push(cleaned);
    }
  }

  const out: SpkQueryToken[] = [];
  const seen = new Set<string>();
  for (const token of rawTokens) {
    const parsed = parseNomorBerkasDataUkur(token);
    if (!parsed.noBerkas) continue;
    const dedupKey = parsed.tahun
      ? `${parsed.noBerkas.toUpperCase()}/${parsed.tahun}`
      : parsed.noBerkas.toUpperCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push({
      raw: token,
      noBerkas: parsed.noBerkas,
      tahun: parsed.tahun || null,
      kunci: parsed.tahun ? `${parsed.noBerkas}/${parsed.tahun}` : null,
    });
  }

  return out;
}

export function rapikanSpasiTeksNama(raw: string): string {
  return String(raw || '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s+,/g, ',')
    .toUpperCase();
}

export function rapikanKecamatanSpk(raw: string): string {
  const clean = String(raw || '').replace(/\u00A0/g, ' ').trim();
  if (!clean) return '';
  const { kecKey } = normalisasiKunciWilayah(clean, '');
  return kecKey || clean.toUpperCase().replace(/\s+/g, '');
}

export function petakanPuDataUkurKeOpname(
  puRawList: string[],
  spkConfig?: SpkConfig | null
): { namaPU: string; dariMapping: boolean; ganda: boolean } {
  const rules =
    spkConfig?.pemetaanPU && spkConfig.pemetaanPU.length > 0
      ? spkConfig.pemetaanPU
      : DEFAULT_SPK_PEMETAAN_PU;
  const mapRules = new Map<string, string>();
  for (const r of rules) {
    const k = normalisasiNamaTeks(r.mentah);
    const v = String(r.standar || '').trim().replace(/\s+/g, ' ').toUpperCase();
    if (k && v) mapRules.set(k, v);
  }

  const mappedList: string[] = [];
  let dariMapping = false;
  for (const raw of puRawList) {
    const norm = normalisasiNamaTeks(raw);
    if (!norm) continue;
    const hit = mapRules.get(norm);
    if (hit) {
      dariMapping = true;
      if (!mappedList.includes(hit)) mappedList.push(hit);
    } else if (!mappedList.includes(norm)) {
      mappedList.push(norm);
    }
  }

  return {
    namaPU: mappedList[0] || '',
    dariMapping,
    ganda: mappedList.length > 1,
  };
}

export function petakanKegiatanKePermohonanOpname(
  kegiatanRaw: string,
  spkConfig?: SpkConfig | null
): string {
  const norm = normalisasiNamaTeks(kegiatanRaw);
  if (!norm) return '';

  const rules =
    spkConfig?.pemetaanPermohonan && spkConfig.pemetaanPermohonan.length > 0
      ? spkConfig.pemetaanPermohonan
      : DEFAULT_SPK_PEMETAAN_PERMOHONAN;

  for (const r of rules) {
    if (normalisasiNamaTeks(r.mentah) === norm) {
      return String(r.standar || '').trim().replace(/\s+/g, ' ');
    }
  }

  // Fallback typo umum yang belum masuk kamus
  if (/^PENGE?KURAN\s+DAN\s+PEMETAAN\s+KADASTRAL$/.test(norm)) {
    return 'PENGUKURAN DAN PEMETAAN KADASTRAL';
  }
  return norm;
}

export interface ValidasiWilayahDesaLookup {
  validCompositeKeys: Set<string>;
  validKecamatanSet: Set<string>;
  desaToKecamatan: Map<string, string[]>;
}

export function bangunLookupWilayahSpk(
  fiturList: { kecamatan: string; desa: string; key: string; isKawasanHutan?: boolean }[]
): ValidasiWilayahDesaLookup {
  const validCompositeKeys = new Set<string>();
  const validKecamatanSet = new Set<string>();
  const desaToKecamatan = new Map<string, string[]>();

  for (const f of fiturList) {
    if (f.isKawasanHutan) continue;
    validCompositeKeys.add(f.key);
    validKecamatanSet.add(f.kecamatan);
    const { desaKey } = normalisasiKunciWilayah(f.kecamatan, f.desa);
    const list = desaToKecamatan.get(desaKey) || [];
    if (!list.includes(f.kecamatan)) {
      list.push(f.kecamatan);
      desaToKecamatan.set(desaKey, list);
    }
  }

  return { validCompositeKeys, validKecamatanSet, desaToKecamatan };
}

export function validasiWilayahKandidatSpk(
  kecamatan: string,
  desa: string,
  lookup?: ValidasiWilayahDesaLookup | null
): { valid: boolean; saran?: string } {
  if (!lookup || lookup.validCompositeKeys.size === 0) {
    return { valid: true };
  }
  if (!kecamatan || !desa) {
    return { valid: false, saran: 'Desa atau kecamatan masih kosong.' };
  }
  const { kecKey, desaKey, compositeKey } = normalisasiKunciWilayah(kecamatan, desa);
  if (lookup.validCompositeKeys.has(compositeKey)) {
    return { valid: true };
  }
  if (lookup.validKecamatanSet.has(desaKey) && lookup.validCompositeKeys.has(`${desaKey}::${kecKey}`)) {
    return { valid: false, saran: `Kolom tertukar? Seharusnya Desa ${kecKey}, Kec. ${desaKey}.` };
  }
  const kecMatches = lookup.desaToKecamatan.get(desaKey);
  if (kecMatches && kecMatches.length > 0) {
    return {
      valid: false,
      saran: `Desa "${desa}" di peta resmi terdaftar pada Kec. ${kecMatches.slice(0, 2).join(' / ')}.`,
    };
  }
  if (!lookup.validKecamatanSet.has(kecKey)) {
    return { valid: false, saran: `Kecamatan "${kecamatan}" belum cocok daftar resmi Kab. Jombang.` };
  }
  return {
    valid: false,
    saran: `Ejaan desa "${desa}" di Kec. ${kecamatan} belum cocok batas desa resmi.`,
  };
}

export function bangunExistingIndexMap(
  existingList: SpkExistingIndexItem[]
): Map<string, SpkExistingIndexItem> {
  const map = new Map<string, SpkExistingIndexItem>();
  for (const item of existingList) {
    const no = String(item.noBerkas || '').trim().toUpperCase();
    const thn = String(item.tahun || '').trim();
    if (no && thn) {
      map.set(`${no}/${thn}`, item);
    }
    const b = String(item.berkas || '').trim().toUpperCase().replace(/\s+/g, '');
    if (b && !map.has(b)) {
      map.set(b, item);
    }
  }
  return map;
}

export function buatKandidatDariBarisDataUkur(
  raw: DataUkurRawRow,
  options: {
    spkConfig?: SpkConfig | null;
    existingMap: Map<string, SpkExistingIndexItem>;
    wilayahLookup?: ValidasiWilayahDesaLookup | null;
  }
): SpkCandidateRecord {
  const parsedNo = parseNomorBerkasDataUkur(raw.berkasRaw);
  const parsedTglSpk = parseTanggalIndonesiaFleksibel(raw.tglSpkRaw);
  const parsedTglEntry = !parsedTglSpk.valid
    ? parseTanggalIndonesiaFleksibel(raw.tglEntryRaw)
    : null;

  const tglFinal = parsedTglSpk.valid
    ? parsedTglSpk
    : parsedTglEntry?.valid
    ? parsedTglEntry
    : { iso: '', teks: '', valid: false };

  const tahunFinal =
    parsedNo.tahun || (tglFinal.iso ? tglFinal.iso.slice(0, 4) : '');
  const kunci =
    parsedNo.noBerkas && tahunFinal
      ? `${parsedNo.noBerkas}/${tahunFinal}`
      : parsedNo.kunci;

  const nama = rapikanSpasiTeksNama(raw.namaRaw);
  const desa = rapikanSpasiTeksNama(raw.desaRaw);
  const kecamatan = rapikanKecamatanSpk(raw.kecamatanRaw);
  const permohonan = petakanKegiatanKePermohonanOpname(
    raw.jenisKegiatanRaw,
    options.spkConfig
  );
  const puRes = petakanPuDataUkurKeOpname(raw.puTerdeteksi, options.spkConfig);

  const existingInfo = kunci ? options.existingMap.get(kunci.toUpperCase()) : undefined;
  const sudahAdaDiOpname = Boolean(existingInfo);

  const wilayahCek = validasiWilayahKandidatSpk(kecamatan, desa, options.wilayahLookup);

  const peringatan: string[] = [];
  let peringatanKritis = false;

  if (!parsedNo.noBerkas || !/^\d{4}$/.test(tahunFinal)) {
    peringatan.push('Nomor berkas atau tahun 4 digit belum lengkap');
    peringatanKritis = true;
  }
  if (!nama) {
    peringatan.push('Nama pemohon kosong');
    peringatanKritis = true;
  }
  if (!desa || !kecamatan) {
    peringatan.push('Desa atau kecamatan masih kosong');
    peringatanKritis = true;
  }
  if (!permohonan) {
    peringatan.push('Jenis permohonan kosong');
    peringatanKritis = true;
  }
  if (!puRes.namaPU) {
    peringatan.push('PU belum ditandai angka 1 di DATA UKUR (pilih manual)');
    peringatanKritis = true;
  } else if (puRes.ganda) {
    peringatan.push(
      `Terdeteksi lebih dari 1 PU di DATA UKUR (${raw.puTerdeteksi.join(', ')}), harap pastikan PU utama`
    );
  }
  if (!tglFinal.iso) {
    peringatan.push(
      raw.tglSpkRaw
        ? `Tanggal SPK tidak dikenali ("${raw.tglSpkRaw}")`
        : 'Tanggal SPK kosong'
    );
    peringatanKritis = true;
  } else if (!parsedTglSpk.valid && parsedTglEntry?.valid) {
    peringatan.push('Menggunakan tanggal kolom A karena kolom TGL SPK kosong/tidak valid');
  }
  if (!wilayahCek.valid && wilayahCek.saran) {
    peringatan.push(wilayahCek.saran);
  }

  return {
    uid: `du-${raw.rowExcel}-${kunci || raw.berkasRaw}`,
    sourceRowExcel: raw.rowExcel,
    noBerkas: parsedNo.noBerkas,
    tahun: tahunFinal,
    kunci,
    noSpk: raw.noSpk,
    namaRaw: raw.namaRaw,
    nama,
    desaRaw: raw.desaRaw,
    desa,
    kecamatanRaw: raw.kecamatanRaw,
    kecamatan,
    jenisKegiatanRaw: raw.jenisKegiatanRaw,
    permohonan,
    puRawList: raw.puTerdeteksi,
    namaPU: puRes.namaPU,
    tglSpkRaw: raw.tglSpkRaw,
    tglSPKISO: tglFinal.iso,
    tglSPKTeks: tglFinal.iso ? formatTanggalTeks(tglFinal.iso) : '',
    posisiAsli: puRes.namaPU,
    tanggalPosisiISO: tglFinal.iso,
    sudahAdaDiOpname,
    existingInfo,
    peringatan,
    peringatanKritis,
    wilayahValidPeta: wilayahCek.valid,
    saranWilayah: wilayahCek.saran,
  };
}

export interface SeleksiSpkResult {
  kandidat: SpkCandidateRecord[];
  tidakDitemukan: string[];
  totalCocok: number;
  siapInputCount: number;
  duplikatCount: number;
  perluPerhatianCount: number;
}

export function seleksiKandidatSpk(params: {
  rows: DataUkurRawRow[];
  mode: SpkInputMode;
  pasteQueryText?: string;
  dariTanggalISO?: string;
  sampaiTanggalISO?: string;
  filterPU?: string;
  hanyaBelumDiOpname?: boolean;
  spkConfig?: SpkConfig | null;
  existingList: SpkExistingIndexItem[];
  wilayahLookup?: ValidasiWilayahDesaLookup | null;
}): SeleksiSpkResult {
  const existingMap = bangunExistingIndexMap(params.existingList);
  const kandidat: SpkCandidateRecord[] = [];
  const tidakDitemukan: string[] = [];

  if (params.mode === 'PASTE_LIST') {
    const queries = parseDaftarQueryNomorBerkas(params.pasteQueryText || '');
    if (queries.length === 0) {
      return {
        kandidat: [],
        tidakDitemukan: [],
        totalCocok: 0,
        siapInputCount: 0,
        duplikatCount: 0,
        perluPerhatianCount: 0,
      };
    }

    // Indeks baris DATA UKUR (ambil kemunculan paling bawah bila ada baris ulang di Excel)
    const byFullKey = new Map<string, DataUkurRawRow>();
    const byNoOnly = new Map<string, DataUkurRawRow[]>();
    for (const row of params.rows) {
      const p = parseNomorBerkasDataUkur(row.berkasRaw);
      if (!p.noBerkas) continue;
      if (p.tahun) {
        byFullKey.set(`${p.noBerkas.toUpperCase()}/${p.tahun}`, row);
      }
      const noKey = p.noBerkas.toUpperCase();
      const arr = byNoOnly.get(noKey) || [];
      arr.push(row);
      byNoOnly.set(noKey, arr);
    }

    const addedRows = new Set<number>();
    for (const q of queries) {
      let matched: DataUkurRawRow | undefined;
      if (q.kunci) {
        matched = byFullKey.get(q.kunci.toUpperCase());
      } else {
        const list = byNoOnly.get(q.noBerkas.toUpperCase());
        if (list && list.length > 0) {
          matched = list[list.length - 1];
        }
      }

      if (!matched) {
        tidakDitemukan.push(q.raw);
        continue;
      }
      if (addedRows.has(matched.rowExcel)) continue;
      addedRows.add(matched.rowExcel);

      kandidat.push(
        buatKandidatDariBarisDataUkur(matched, {
          spkConfig: params.spkConfig,
          existingMap,
          wilayahLookup: params.wilayahLookup,
        })
      );
    }
  } else {
    const dari = String(params.dariTanggalISO || '').trim();
    const sampai = String(params.sampaiTanggalISO || '').trim();
    const puFilterNorm =
      params.filterPU && params.filterPU !== 'ALL'
        ? normalisasiNamaTeks(params.filterPU)
        : '';

    const seenKeys = new Set<string>();
    // Iterasi dari atas ke bawah agar urutan sesuai nomor urut / tanggal SPK di DATA UKUR
    for (const row of params.rows) {
      const cand = buatKandidatDariBarisDataUkur(row, {
        spkConfig: params.spkConfig,
        existingMap,
        wilayahLookup: params.wilayahLookup,
      });

      if (dari && (!cand.tglSPKISO || cand.tglSPKISO < dari)) continue;
      if (sampai && (!cand.tglSPKISO || cand.tglSPKISO > sampai)) continue;
      if (puFilterNorm) {
        if (puFilterNorm === 'TANPA_PU') {
          if (cand.namaPU) continue;
        } else if (normalisasiNamaTeks(cand.namaPU) !== puFilterNorm) {
          continue;
        }
      }
      if (params.hanyaBelumDiOpname && cand.sudahAdaDiOpname) continue;

      const dedupKey = cand.kunci ? cand.kunci.toUpperCase() : `row-${cand.sourceRowExcel}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      kandidat.push(cand);
    }
  }

  let siapInputCount = 0;
  let duplikatCount = 0;
  let perluPerhatianCount = 0;
  for (const k of kandidat) {
    if (k.sudahAdaDiOpname) {
      duplikatCount++;
    } else {
      siapInputCount++;
      if (k.peringatanKritis || k.peringatan.length > 0) {
        perluPerhatianCount++;
      }
    }
  }

  return {
    kandidat,
    tidakDitemukan,
    totalCocok: kandidat.length,
    siapInputCount,
    duplikatCount,
    perluPerhatianCount,
  };
}

/**
 * Cadangan ekspor TSV sesuai susunan aktual tab OPNAME (kolom A:R):
 * A kosong, B=NO BERKAS UKUR, C=TAHUN, D=NAMA, E=DESA, F=KECAMATAN, G=PERMOHONAN,
 * H=Nama PU, I=Tanggal SPK (dd/MM/yyyy), J:N kosong, O=Posisi (=Nama PU),
 * P=TANGGAL POSISI (=Tanggal SPK dd/MM/yyyy), Q:R kosong.
 */
export function bangunTsvSiapTempelOpname(items: SpkCommitItemInput[]): string {
  const cleanCell = (v: string) =>
    String(v || '').replace(/[\t\r\n]+/g, ' ').trim();

  return items
    .map((item) => {
      const tglTeks = formatTanggalTeks(item.tglSPKISO);
      const tglDisplay = tglTeks === '-' ? '' : tglTeks;
      const cols = [
        '', // A: Kolom 1 (kosong)
        cleanCell(item.noBerkas), // B: NO BERKAS UKUR
        cleanCell(item.tahun), // C: TAHUN
        cleanCell(item.nama), // D: NAMA
        cleanCell(item.desa), // E: DESA
        cleanCell(item.kecamatanAsli), // F: KECAMATAN
        cleanCell(item.permohonan), // G: PERMOHONAN
        cleanCell(item.namaPU), // H: Nama PU
        tglDisplay, // I: Tanggal SPK (dd/MM/yyyy)
        '', // J: TGL Setor PU/PG
        '', // K: Nama PG dan Entry SU
        '', // L: Korsub Tematik
        '', // M: Korsub Survei
        '', // N: Kasi
        cleanCell(item.namaPU), // O: Posisi (= Nama PU)
        tglDisplay, // P: TANGGAL POSISI (= Tanggal SPK dd/MM/yyyy)
        '', // Q: KETERANGAN
        '', // R: ENTRY SU
      ];
      return cols.join('\t');
    })
    .join('\n');
}
