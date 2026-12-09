import type { LaporanTemuanSync } from '@/types/simon';

export interface RingkasanTemuanSync {
  duplikat: number;
  janggal: number;
  namaBaru: number;
  barisError: number;
  total: number;
}

/**
 * Menghitung jumlah temuan aktual pada laporan sinkronisasi (menggunakan total asli
 * bila tersedia agar tidak terpotong oleh batas sampel daftar rincian).
 */
export function hitungRingkasanTemuanSync(
  laporan?: LaporanTemuanSync | null
): RingkasanTemuanSync {
  if (!laporan) {
    return { duplikat: 0, janggal: 0, namaBaru: 0, barisError: 0, total: 0 };
  }
  const duplikat = Math.max(
    laporan.daftarDuplikat.length,
    Number(laporan.totalDuplikat) || 0
  );
  const janggal = Math.max(
    laporan.daftarAnomaliJanggal.length,
    Number(laporan.totalAnomaliJanggal) || 0
  );
  const namaBaru = Math.max(
    laporan.namaBaruList.length,
    Number(laporan.totalNamaBaru) || 0
  );
  const barisError = Number(laporan.barisErrorDilewati) || 0;
  return {
    duplikat,
    janggal,
    namaBaru,
    barisError,
    total: duplikat + janggal + namaBaru + barisError,
  };
}
