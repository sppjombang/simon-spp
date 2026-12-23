import { describe, expect, it } from 'vitest';
import {
  formatWaktuWib,
  hitungSelisihHariKeHariIniWib,
  tahunSaatIniWib,
  tanggalHariIniWibISO,
} from '@/lib/time-wib';

describe('time-wib deterministic UTC+7', () => {
  it('rolls over to next day between 17:00 UTC and 23:59 UTC (00:00–06:59 WIB)', () => {
    // 2026-08-17 17:30:00 UTC === 2026-08-18 00:30:00 WIB
    const utcEvening = new Date('2026-08-17T17:30:00.000Z');
    expect(tanggalHariIniWibISO(utcEvening)).toBe('2026-08-18');
    expect(formatWaktuWib(utcEvening)).toBe('18 Agu 2026, 00:30 WIB');
  });

  it('handles New Year crossover UTC -> WIB accurately', () => {
    // 2026-12-31 18:00:00 UTC === 2027-01-01 01:00:00 WIB
    const newYearWib = new Date('2026-12-31T18:00:00.000Z');
    expect(tahunSaatIniWib(newYearWib)).toBe(2027);
    expect(tanggalHariIniWibISO(newYearWib)).toBe('2027-01-01');
    expect(formatWaktuWib(newYearWib)).toBe('01 Jan 2027, 01:00 WIB');
  });

  it('computes calendar day differences relative to WIB today without UTC drift', () => {
    const now = new Date('2026-08-17T18:00:00.000Z'); // 18 Agu 2026 01:00 WIB
    expect(hitungSelisihHariKeHariIniWib('2026-08-18', now)).toBe(0);
    expect(hitungSelisihHariKeHariIniWib('2026-08-03', now)).toBe(15);
    expect(hitungSelisihHariKeHariIniWib('2026-08-20', now)).toBe(-2);
    expect(hitungSelisihHariKeHariIniWib('invalid-date', now)).toBeNull();
    expect(hitungSelisihHariKeHariIniWib('2026-02-31', now)).toBeNull();
  });
});
