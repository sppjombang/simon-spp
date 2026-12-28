import { describe, expect, it } from 'vitest';
import {
  ambilNilaiMetrik,
  bangunAgregasiSpasial,
  hitungSkalaChoropleth,
  METRIK_PETA_LIST,
  normalisasiKunciWilayah,
} from '@/lib/spatial-engine';
import type { BerkasRecord, FiturDesaMeta } from '@/types/simon';

function buatBerkas(overrides: Partial<BerkasRecord>): BerkasRecord {
  return {
    id: overrides.id ?? 'b-1',
    noBerkas: overrides.noBerkas ?? '1001',
    tahun: overrides.tahun ?? '2026',
    berkas: overrides.berkas ?? '1001/2026',
    noBerkasUkur: overrides.noBerkasUkur ?? '1001/2026',
    nonUkur: overrides.nonUkur ?? '',
    nama: overrides.nama ?? 'PEMOHON UJI',
    desa: overrides.desa ?? 'SAWIJI',
    kecamatanAsli: overrides.kecamatanAsli ?? 'JOGOROTO',
    kecamatan: overrides.kecamatan ?? 'JOGOROTO',
    permohonan: overrides.permohonan ?? 'PEMECAHAN BIDANG',
    namaPU: overrides.namaPU ?? 'SANTOSO',
    tglSPKISO: overrides.tglSPKISO ?? '2026-01-10',
    tglSetorPUISO: overrides.tglSetorPUISO ?? '',
    namaPG: overrides.namaPG ?? 'AZIQ',
    korsubTematikISO: overrides.korsubTematikISO ?? '',
    korsubSurveiISO: overrides.korsubSurveiISO ?? '',
    kasiISO: overrides.kasiISO ?? '',
    posisiAsli: overrides.posisiAsli ?? 'SANTOSO',
    statusStandar: overrides.statusStandar ?? 'Diproses SPP',
    petugas: overrides.petugas ?? 'SANTOSO',
    tanggalPosisiISO: overrides.tanggalPosisiISO ?? '2026-01-12',
    tanggalPosisiTeks: overrides.tanggalPosisiTeks ?? '12 Jan 2026',
    keterangan: overrides.keterangan ?? '',
    alihmediaSU: overrides.alihmediaSU ?? '',
    tahunJanggal: overrides.tahunJanggal ?? false,
    catatanTahunJanggal: overrides.catatanTahunJanggal ?? '',
    tanggalJanggal: overrides.tanggalJanggal ?? false,
    catatanTanggalJanggal: overrides.catatanTanggalJanggal ?? '',
    berkasGanda: overrides.berkasGanda ?? false,
    catatanGanda: overrides.catatanGanda ?? '',
    tidakDiUnggahanTerakhir: overrides.tidakDiUnggahanTerakhir ?? false,
    tahapan: overrides.tahapan ?? [],
  };
}

const FITUR_CONTOH: FiturDesaMeta[] = [
  {
    id: 'id3517130020',
    kodeDesa: 'id3517130020',
    kodeKec: 'id3517130',
    desa: 'SUMBERJO',
    kecamatan: 'JOMBANG',
    key: 'JOMBANG::SUMBERJO',
  },
  {
    id: 'id3517080009',
    kodeDesa: 'id3517080009',
    kodeKec: 'id3517080',
    desa: 'SUMBERJO',
    kecamatan: 'WONOSALAM',
    key: 'WONOSALAM::SUMBERJO',
  },
  {
    id: 'id3517190008',
    kodeDesa: 'id3517190008',
    kodeKec: 'id3517190',
    desa: 'SUMBERRINGIN',
    kecamatan: 'KABUH',
    key: 'KABUH::SUMBERRINGIN',
  },
  {
    id: 'id3517110001',
    kodeDesa: 'id3517110001',
    kodeKec: 'id3517110',
    desa: 'ALANG ALANG CARUBAN',
    kecamatan: 'JOGOROTO',
    key: 'JOGOROTO::ALANGALANGCARUBAN',
  },
  {
    id: 'id3517190999',
    kodeDesa: 'id3517190999',
    kodeKec: 'id3517190',
    desa: 'PERHUTANI',
    kecamatan: 'KABUH',
    key: 'KABUH::PERHUTANI',
    isKawasanHutan: true,
  },
];

describe('spatial-engine', () => {
  it('memisahkan desa kembar lintas kecamatan menggunakan composite key', () => {
    const berkas = [
      buatBerkas({ id: '1', kecamatan: 'JOMBANG', desa: 'SUMBERJO', statusStandar: 'PHP' }),
      buatBerkas({ id: '2', kecamatan: 'JOMBANG', desa: 'SUMBEREJO', statusStandar: 'Diproses SPP' }),
      buatBerkas({ id: '3', kecamatan: 'WONOSALAM', desa: 'SUMBERJO', statusStandar: 'Diproses SPP' }),
    ];

    const hasil = bangunAgregasiSpasial(berkas, FITUR_CONTOH);

    expect(hasil.perDesa.get('JOMBANG::SUMBERJO')?.total).toBe(2);
    expect(hasil.perDesa.get('JOMBANG::SUMBERJO')?.selesai).toBe(1);
    expect(hasil.perDesa.get('WONOSALAM::SUMBERJO')?.total).toBe(1);
    expect(hasil.totalDesaResmi).toBe(4); // tidak menghitung kawasan hutan PERHUTANI
    expect(hasil.desaBerberkas).toBe(2);
  });

  it('menormalisasi tanda hubung, prefiks DESA, spasi, dan kamus alias typo', () => {
    expect(normalisasiKunciWilayah('Jogo Roto', 'Desa Alang-Alang Caruban').compositeKey).toBe(
      'JOGOROTO::ALANGALANGCARUBAN'
    );
    expect(normalisasiKunciWilayah('KABUH', 'SUMBERINGIN').compositeKey).toBe(
      'KABUH::SUMBERRINGIN'
    );
    expect(normalisasiKunciWilayah('KSAMBEN', 'POJOK REJO').compositeKey).toBe(
      'KESAMBEN::POJOKREJO'
    );
  });

  it('menjamin rekonsiliasi 100% dan mencatat berkas anomali wilayah beserta saran', () => {
    const berkas = [
      buatBerkas({ id: '1', kecamatan: 'KABUH', desa: 'SUMBERINGIN' }),
      buatBerkas({ id: '2', kecamatan: 'JOGOROTO', desa: 'ALANG-ALANG CARUBAN' }),
      buatBerkas({ id: '3', kecamatan: 'SUMBERTEGUH', desa: 'KUDU', noBerkas: '9001' }),
      buatBerkas({ id: '4', kecamatan: 'KABUH', desa: 'SUMBERJO', noBerkas: '9002' }),
    ];

    const hasil = bangunAgregasiSpasial(berkas, FITUR_CONTOH);

    expect(hasil.totalTerpetakan).toBe(2);
    expect(hasil.totalBelumTerpetakan).toBe(2);
    expect(hasil.totalTerpetakan + hasil.totalBelumTerpetakan).toBe(hasil.totalBerkas);
    expect(hasil.belumTerpetakan).toHaveLength(2);
    const crossHint = hasil.belumTerpetakan.find((u) => u.desa === 'SUMBERJO');
    expect(crossHint?.saran).toContain('JOMBANG');
  });

  it('menghitung skala kelas choropleth untuk hitungan dan persentase tanpa NaN', () => {
    const berkas = [
      ...Array.from({ length: 12 }, (_, i) =>
        buatBerkas({ id: `a-${i}`, kecamatan: 'JOMBANG', desa: 'SUMBERJO', statusStandar: 'PHP' })
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        buatBerkas({
          id: `b-${i}`,
          kecamatan: 'WONOSALAM',
          desa: 'SUMBERJO',
          statusStandar: 'Diproses SPP',
        })
      ),
    ];

    const hasil = bangunAgregasiSpasial(berkas, FITUR_CONTOH);
    const skalaTotal = hitungSkalaChoropleth(hasil.daftarDesa, 'total');
    expect(skalaTotal.bins.length).toBeGreaterThanOrEqual(2);
    expect(skalaTotal.classify(hasil.perDesa.get('JOMBANG::SUMBERJO'))).toBe(
      skalaTotal.bins.length - 1
    );
    expect(skalaTotal.classify(hasil.perDesa.get('KABUH::SUMBERRINGIN'))).toBe(-1);

    const skalaPersen = hitungSkalaChoropleth(hasil.daftarDesa, 'persenTuntas');
    expect(skalaPersen.classify(hasil.perDesa.get('JOMBANG::SUMBERJO'))).toBe(4); // 100%
    expect(skalaPersen.classify(hasil.perDesa.get('WONOSALAM::SUMBERJO'))).toBe(0); // 0%
    expect(skalaPersen.classify(hasil.perDesa.get('KABUH::SUMBERRINGIN'))).toBe(-1); // 0 berkas
    expect(ambilNilaiMetrik(hasil.perDesa.get('KABUH::SUMBERRINGIN'), 'persenTuntas')).toBe(-1);
  });

  it('menjamin gradasi warna choropleth semakin tinggi nilai semakin gelap di mode terang maupun gelap', () => {
    const luminansi = (hex: string): number => {
      const r = parseInt(hex.slice(1, 3), 16) / 255;
      const g = parseInt(hex.slice(3, 5), 16) / 255;
      const b = parseInt(hex.slice(5, 7), 16) / 255;
      const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };

    for (const cfg of METRIK_PETA_LIST) {
      for (const palette of [cfg.paletteLight, cfg.paletteDark]) {
        for (let i = 1; i < palette.length; i++) {
          expect(luminansi(palette[i])).toBeLessThan(luminansi(palette[i - 1]));
        }
      }
    }
  });
});
