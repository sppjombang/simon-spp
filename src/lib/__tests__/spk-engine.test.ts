import { describe, expect, it } from 'vitest';
import { generateAppsScriptBridgeCode } from '@/lib/google-apps-script-template';
import {
  bangunTsvSiapTempelOpname,
  parseDaftarQueryNomorBerkas,
  parseNomorBerkasDataUkur,
  parseTanggalIndonesiaFleksibel,
  petakanKegiatanKePermohonanOpname,
  petakanPuDataUkurKeOpname,
  rapikanKecamatanSpk,
  rapikanSpasiTeksNama,
  seleksiKandidatSpk,
} from '@/lib/spk-engine';
import type { DataUkurRawRow, SpkExistingIndexItem } from '@/types/simon';

describe('spk-engine: parser tanggal format OPNAME (dd/MM/yyyy)', () => {
  it('mem-parse teks tanggal Indonesia dan typo lapangan ke format 29/12/2026', () => {
    expect(parseTanggalIndonesiaFleksibel('29 Desember 2026')).toEqual({
      iso: '2026-12-29',
      teks: '29/12/2026',
      valid: true,
    });
    expect(parseTanggalIndonesiaFleksibel('06April 2026')).toEqual({
      iso: '2026-04-06',
      teks: '06/04/2026',
      valid: true,
    });
    expect(parseTanggalIndonesiaFleksibel('07/ April 2026')).toEqual({
      iso: '2026-04-07',
      teks: '07/04/2026',
      valid: true,
    });
    expect(parseTanggalIndonesiaFleksibel('30April 2026')).toEqual({
      iso: '2026-04-30',
      teks: '30/04/2026',
      valid: true,
    });
    expect(parseTanggalIndonesiaFleksibel('03 J uni 2026')).toEqual({
      iso: '2026-06-03',
      teks: '03/06/2026',
      valid: true,
    });
    expect(parseTanggalIndonesiaFleksibel('24Juni 2026')).toEqual({
      iso: '2026-06-24',
      teks: '24/06/2026',
      valid: true,
    });
    // Serial tanggal Excel 46385 => 2026-12-29 => 29/12/2026
    expect(parseTanggalIndonesiaFleksibel('46385')).toEqual({
      iso: '2026-12-29',
      teks: '29/12/2026',
      valid: true,
    });
    // Tanggal tidak valid kalender ditolak
    expect(parseTanggalIndonesiaFleksibel('31 Februari 2026').valid).toBe(false);
  });
});

describe('spk-engine: standarisasi nomor, nama, kecamatan, PU, dan jenis permohonan', () => {
  it('memecah nomor berkas standar dan anomali spasi', () => {
    expect(parseNomorBerkasDataUkur('97301/2026')).toEqual({
      noBerkas: '97301',
      tahun: '2026',
      kunci: '97301/2026',
    });
    expect(parseNomorBerkasDataUkur('16023 2026')).toEqual({
      noBerkas: '16023',
      tahun: '2026',
      kunci: '16023/2026',
    });
  });

  it('merapikan spasi nama dan kecamatan berspasi huruf', () => {
    expect(rapikanSpasiTeksNama('  MUHAMMAD   ROFIK , SH ')).toBe('MUHAMMAD ROFIK, SH');
    expect(rapikanKecamatanSpk('D I W E K')).toBe('DIWEK');
    expect(rapikanKecamatanSpk('G U D O')).toBe('GUDO');
    expect(rapikanKecamatanSpk('KSAMBEN')).toBe('KESAMBEN');
  });

  it('memetakan header PU DATA UKUR ke nama baku OPNAME produksi', () => {
    expect(petakanPuDataUkurKeOpname(['FILZA']).namaPU).toBe('NABILA A. FILZANI');
    expect(petakanPuDataUkurKeOpname(['NOFI']).namaPU).toBe('NOFI LAILI R');
    expect(petakanPuDataUkurKeOpname(['ULIL']).namaPU).toBe('KHOLIL');
    expect(petakanPuDataUkurKeOpname(['DEDY']).namaPU).toBe('DEDY SETIAWAN');
    expect(petakanPuDataUkurKeOpname(['AYUS']).namaPU).toBe('AYUSTIN');
    expect(petakanPuDataUkurKeOpname(['Tri Erwan Yuniarko']).namaPU).toBe('TRI ERWAN YUNIARTO');

    const ganda = petakanPuDataUkurKeOpname(['SUGESTI', 'ULIL']);
    expect(ganda.ganda).toBe(true);
    expect(ganda.namaPU).toBe('SUGESTI');
  });

  it('memetakan jenis kegiatan DATA UKUR termasuk typo ke permohonan baku OPNAME', () => {
    expect(petakanKegiatanKePermohonanOpname('Pengekuran  Dan Pemetaan Kadastral')).toBe(
      'PENGUKURAN DAN PEMETAAN KADASTRAL'
    );
    expect(
      petakanKegiatanKePermohonanOpname('Pendaftaran Tanah Pertama Kali Penegasan Tanah Wakaf')
    ).toBe('WAKAF PERTAMA KALI');
    expect(petakanKegiatanKePermohonanOpname('Pemecahan Bidang Waris')).toBe(
      'WARIS DENGAN PEMECAHAN'
    );
    expect(petakanKegiatanKePermohonanOpname('Pemecahan Wakaf')).toBe(
      'PEMECAHAN BIDANG WAKAF'
    );
  });
});

describe('spk-engine: mode seleksi PASTE_LIST, AUTO_DETECT, duplikasi, dan ekspor TSV', () => {
  const sampleRows: DataUkurRawRow[] = [
    {
      rowExcel: 4675,
      berkasRaw: '95869/2026',
      urutRaw: '4674',
      noSpk: '1919/St-12.12/XII/2026',
      tglEntryRaw: '28 Desember 2026',
      tglSpkRaw: '28 Desember 2026',
      namaRaw: 'WIJIK,CS',
      desaRaw: 'BALONGBESUK',
      kecamatanRaw: 'D I W E K',
      jenisKegiatanRaw: 'Pemecahan Bidang',
      puTerdeteksi: ['DEDY'],
      pembantuUkur: [],
    },
    {
      rowExcel: 4677,
      berkasRaw: '97302/2026',
      urutRaw: '4676',
      noSpk: '1921/St-12.12/XII/2026',
      tglEntryRaw: '29 Desember 2026',
      tglSpkRaw: '29 Desember 2026',
      namaRaw: 'MUHAMMAD ROFIK',
      desaRaw: 'TUNGGORONO',
      kecamatanRaw: 'JOMBANG',
      jenisKegiatanRaw: 'Pengukuran Dan Pemetaan Kadastral',
      puTerdeteksi: ['SULIKAH'],
      pembantuUkur: ['M. ANSORI'],
    },
    {
      rowExcel: 4678,
      berkasRaw: '97999/2026',
      urutRaw: '4677',
      noSpk: '1925/St-12.12/XII/2026',
      tglEntryRaw: '30 Desember 2026',
      tglSpkRaw: '30 Desember 2026',
      namaRaw: 'AHMAD FAUZI',
      desaRaw: 'KADEMANGAN',
      kecamatanRaw: 'MOJOAGUNG',
      jenisKegiatanRaw: 'Penataan batas',
      puTerdeteksi: [],
      pembantuUkur: [],
    },
  ];

  const existingOpname: SpkExistingIndexItem[] = [
    {
      id: 'row-2817',
      noBerkas: '95869',
      tahun: '2026',
      berkas: '95869/2026',
      rowExcel: 2817,
      nama: 'WIJIK,CS',
      posisiAsli: 'DEDY SETIAWAN',
      tglSPKISO: '2026-12-28',
    },
  ];

  it('mengurai daftar nomor berkas tempelan dan memisahkan siap input, duplikat, dan tidak ditemukan', () => {
    const queries = parseDaftarQueryNomorBerkas('95869/2026, 97302/2026\n99999/2026');
    expect(queries).toHaveLength(3);

    const res = seleksiKandidatSpk({
      rows: sampleRows,
      mode: 'PASTE_LIST',
      pasteQueryText: '95869/2026\n97302/2026\n99999/2026',
      existingList: existingOpname,
    });

    expect(res.tidakDitemukan).toEqual(['99999/2026']);
    expect(res.duplikatCount).toBe(1);
    expect(res.siapInputCount).toBe(1);

    const baru = res.kandidat.find((k) => k.kunci === '97302/2026');
    expect(baru?.namaPU).toBe('SULIKAH');
    expect(baru?.posisiAsli).toBe('SULIKAH');
    expect(baru?.tglSPKTeks).toBe('29/12/2026');
    expect(baru?.peringatanKritis).toBe(false);
  });

  it('mode AUTO_DETECT menyaring berkas belum di OPNAME dan menandai baris tanpa PU', () => {
    const res = seleksiKandidatSpk({
      rows: sampleRows,
      mode: 'AUTO_DETECT',
      dariTanggalISO: '2026-12-28',
      sampaiTanggalISO: '2026-12-30',
      hanyaBelumDiOpname: true,
      existingList: existingOpname,
    });

    expect(res.kandidat.map((k) => k.kunci)).toEqual(['97302/2026', '97999/2026']);
    const tanpaPu = res.kandidat.find((k) => k.kunci === '97999/2026');
    expect(tanpaPu?.peringatanKritis).toBe(true);
    expect(tanpaPu?.peringatan.some((p) => /PU/i.test(p))).toBe(true);
  });

  it('membangun TSV 18 kolom (A:R) dengan format tanggal dd/MM/yyyy dan J:N, Q:R kosong', () => {
    const tsv = bangunTsvSiapTempelOpname([
      {
        noBerkas: '97302',
        tahun: '2026',
        nama: 'MUHAMMAD ROFIK',
        desa: 'TUNGGORONO',
        kecamatanAsli: 'JOMBANG',
        permohonan: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
        namaPU: 'SULIKAH',
        tglSPKISO: '2026-12-29',
      },
    ]);
    const cols = tsv.split('\t');
    expect(cols).toHaveLength(18);
    expect(cols[0]).toBe(''); // A kosong
    expect(cols[1]).toBe('97302'); // B
    expect(cols[2]).toBe('2026'); // C
    expect(cols[7]).toBe('SULIKAH'); // H
    expect(cols[8]).toBe('29/12/2026'); // I
    expect(cols.slice(9, 14)).toEqual(['', '', '', '', '']); // J:N kosong
    expect(cols[14]).toBe('SULIKAH'); // O = Posisi
    expect(cols[15]).toBe('29/12/2026'); // P = Tanggal Posisi
    expect(cols.slice(16, 18)).toEqual(['', '']); // Q:R kosong
  });
});

describe('google-apps-script-template: dukungan append_spk_batch, check_spk_target, dan anti-bentrok', () => {
  it('menghasilkan kode Apps Script valid sintaks JS dengan anti-bentrok, check_spk_target, dan format dd/mm/yyyy', () => {
    const code = generateAppsScriptBridgeCode({
      token: 'test-token-123456',
      defaultSheetName: 'OPNAME',
    });
    // Pastikan seluruh skrip valid secara sintaks JavaScript
    expect(() => new Function(code)).not.toThrow();
    expect(code).toContain("action === 'append_spk_batch'");
    expect(code).toContain("action === 'check_spk_target'");
    expect(code).toContain('function isRowOccupied_(');
    expect(code).toContain('function findLastDataRow_(');
    expect(code).toContain('function isRowRangeCompletelyEmpty_(');
    expect(code).toContain('function findSafeAppendStartRow_(');
    expect(code).toContain('function handleCheckSpkTarget_(');
    expect(code).toContain('function handleAppendSpkBatch_(');
    expect(code).toContain("var OPNAME_DATE_FORMAT = 'dd/mm/yyyy';");
    expect(code).toContain('getDisplayValues()');
  });
});
