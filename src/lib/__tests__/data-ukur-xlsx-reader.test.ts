import { describe, expect, it } from 'vitest';
import { parseDataUkurXlsxBuffer } from '@/lib/data-ukur-xlsx-reader';
import { buildWorkbookXlsxBuffer } from '@/lib/excel-io';

describe('data-ukur-xlsx-reader: selective ZIP/XML reader untuk sheet DATA UKUR', () => {
  it('hanya membaca sheet DATA UKUR, mendeteksi matriks PU, dan mengabaikan baris kosong & teks salah geser', async () => {
    const headers = new Array<string>(53).fill('');
    headers[0] = 'TANGGAL';
    headers[1] = 'URUT';
    headers[2] = 'BERKAS';
    headers[12] = 'JENIS KEGIATAN';
    headers[16] = '    NAMA';
    headers[18] = 'DESA /  KELURAHAN';
    headers[19] = 'KECAMATAN';
    headers[29] = 'TGL 307  ';
    headers[31] = '0'; // AF bukan kolom PU
    headers[32] = 'SUPRIYANTO';
    headers[36] = 'NOFI';
    headers[43] = 'SULIKAH';
    headers[44] = 'FILZA';
    headers[49] = 'NO SPK';
    headers[50] = 'TGL SPK';
    headers[51] = 'Pembantu ukur 1';

    const row2Index = new Array<string | number>(53).fill('');
    row2Index[0] = 'TGL/BLN/TAHUN';
    row2Index[1] = 0;
    row2Index[2] = 1;

    const row3 = new Array<string | number>(53).fill('');
    row3[0] = '29 Desember 2026';
    row3[1] = 4677;
    row3[2] = '97301/2026';
    row3[12] = 'Pengukuran Dan Pemetaan Kadastral';
    row3[16] = 'MUHAMMAD ROFIK';
    row3[18] = 'TUNGGORONO';
    row3[19] = 'D I W E K';
    row3[31] = 'Non Pertanian'; // teks salah geser di kolom AF -> wajib diabaikan
    row3[43] = 1; // SULIKAH
    row3[49] = ': 1922/St-12.12/XII/2026';
    row3[50] = '29 Desember 2026';
    row3[51] = 'M. ANSORI';

    const row4Empty = new Array<string | number>(53).fill('');
    row4Empty[1] = 4678; // hanya nomor urut tanpa nomor berkas -> wajib dilewati

    const row5MultiPu = new Array<string | number>(53).fill('');
    row5MultiPu[0] = '30 Desember 2026';
    row5MultiPu[1] = 4679;
    row5MultiPu[2] = '97305/2026';
    row5MultiPu[12] = 'Pemecahan Bidang';
    row5MultiPu[16] = 'SITI AMINAH';
    row5MultiPu[18] = 'KERAS';
    row5MultiPu[19] = 'DIWEK';
    row5MultiPu[36] = 1; // NOFI
    row5MultiPu[44] = 1; // FILZA
    row5MultiPu[49] = '1923/St-12.12/XII/2026';
    row5MultiPu[50] = '30 Desember 2026';

    const buf = await buildWorkbookXlsxBuffer([
      { name: 'Chart1', rows: [['dummy']] },
      {
        name: 'DATA UKUR',
        rows: [headers, row2Index, row3, row4Empty, row5MultiPu],
      },
      { name: 'PU', rows: [['PU', 'NIP']] },
    ]);

    const parsed = await parseDataUkurXlsxBuffer(buf);
    expect(parsed.sheetName).toBe('DATA UKUR');
    expect(parsed.puColumnsDetected).toEqual(['SUPRIYANTO', 'NOFI', 'SULIKAH', 'FILZA']);
    expect(parsed.totalValidRows).toBe(2);
    expect(parsed.totalRows2026).toBe(2);

    expect(parsed.rows[0]).toMatchObject({
      rowExcel: 3,
      berkasRaw: '97301/2026',
      noSpk: '1922/St-12.12/XII/2026',
      namaRaw: 'MUHAMMAD ROFIK',
      desaRaw: 'TUNGGORONO',
      kecamatanRaw: 'D I W E K',
      jenisKegiatanRaw: 'Pengukuran Dan Pemetaan Kadastral',
      puTerdeteksi: ['SULIKAH'],
      tglSpkRaw: '29 Desember 2026',
      pembantuUkur: ['M. ANSORI'],
    });

    expect(parsed.rows[1]).toMatchObject({
      rowExcel: 5,
      berkasRaw: '97305/2026',
      puTerdeteksi: ['NOFI', 'FILZA'],
    });
  });
});
