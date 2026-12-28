import { BULAN_ID, BULAN_PANJANG } from '@/data/constants';

export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const HARI_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export interface WibDateParts {
  year: number;
  month: number; // 0-based (0..11)
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

/**
 * Mengembalikan komponen tanggal/jam dalam zona waktu WIB (UTC+7 / Asia/Jakarta)
 * secara deterministik tanpa bergantung pada timezone lokal server.
 */
export function getWibDateParts(date: Date = new Date()): WibDateParts {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

export function tahunSaatIniWib(date: Date = new Date()): number {
  return getWibDateParts(date).year;
}

export function tanggalHariIniWibISO(date: Date = new Date()): string {
  const { year, month, day } = getWibDateParts(date);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Menggeser tanggal kalender WIB sebanyak `deltaHari` hari (negatif = mundur, positif = maju).
 */
export function geserHariWibISO(deltaHari: number, date: Date = new Date()): string {
  const { year, month, day } = getWibDateParts(date);
  const shifted = new Date(Date.UTC(year, month, day + deltaHari));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Menghitung batas retensi N hari kalender WIB (inklusif hari ini).
 * Contoh: retensi 7 hari pada 2026-12-28 => simpan 2026-12-22..2026-12-28; hapus < 2026-12-22.
 */
export function batasRetensiAuditWib(
  hari = 7,
  date: Date = new Date()
): { hariIniISO: string; cutoffDateISO: string; cutoffUtc: Date } {
  const safeHari = Math.max(1, Math.floor(hari));
  const hariIniISO = tanggalHariIniWibISO(date);
  const cutoffDateISO = geserHariWibISO(-(safeHari - 1), date);
  const [y, m, d] = cutoffDateISO.split('-').map(Number);
  const cutoffUtc = new Date(Date.UTC(y, m - 1, d) - WIB_OFFSET_MS);
  return { hariIniISO, cutoffDateISO, cutoffUtc };
}

export function formatJamWib(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return '-';
  const { hour, minute } = getWibDateParts(parsed);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} WIB`;
}

export function formatTanggalLengkapWib(tanggalISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalISO);
  if (!m) return tanggalISO;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const utcDate = new Date(Date.UTC(y, mo, d));
  if (Number.isNaN(utcDate.getTime())) return tanggalISO;
  const namaHari = HARI_ID[utcDate.getUTCDay()] ?? '';
  const namaBulan = BULAN_PANJANG[mo] ?? BULAN_ID[mo] ?? '';
  return `${namaHari}, ${d} ${namaBulan} ${y}`;
}

export function formatWaktuWib(date: Date = new Date()): string {
  const { year, month, day, hour, minute } = getWibDateParts(date);
  return `${String(day).padStart(2, '0')} ${BULAN_ID[month]} ${year}, ${String(hour).padStart(
    2,
    '0'
  )}:${String(minute).padStart(2, '0')} WIB`;
}

/**
 * Menghitung selisih hari kalender dari tanggal ISO (YYYY-MM-DD) hingga hari ini (WIB).
 * Bebas distorsi timezone UTC+0 server cloud maupun DST.
 */
export function hitungSelisihHariKeHariIniWib(
  tanggalISO: string | null | undefined,
  now: Date = new Date()
): number | null {
  if (typeof tanggalISO !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalISO);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const check = new Date(Date.UTC(y, mo, d));
  if (
    Number.isNaN(check.getTime()) ||
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  const wib = getWibDateParts(now);
  const todayUtcMidnight = Date.UTC(wib.year, wib.month, wib.day);
  return Math.floor((todayUtcMidnight - check.getTime()) / 86_400_000);
}
