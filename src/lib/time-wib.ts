import { BULAN_ID } from '@/data/constants';

export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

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
