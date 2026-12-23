import { describe, expect, it } from 'vitest';
import { buildWorkbookXlsxBuffer, parseXlsxBufferToSheets } from '@/lib/excel-io';

describe('excel-io (exceljs adapter)', () => {
  it('round-trips multi-sheet xlsx workbooks cleanly', async () => {
    const buf = await buildWorkbookXlsxBuffer([
      {
        name: 'OPNAME',
        rows: [
          ['NO BERKAS', 'TAHUN', 'NAMA', 'PERMOHONAN', 'Posisi', 'TANGGAL POSISI'],
          ['101', '2026', 'BUDI SANTOSO', 'PENGUKURAN DAN PEMETAAN KADASTRAL', 'LOKET', '15/03/2026'],
          ['102', '2026', 'SITI AMINAH', 'PEMISAHAN', 'SULIKAH', '2026-04-01'],
        ],
      },
      {
        name: 'Rekap PU',
        rows: [
          ['No', 'Nama PU', 'Total'],
          [1, 'SUKARNO', 12],
        ],
      },
    ]);

    expect(buf.byteLength).toBeGreaterThan(100);

    const parsed = await parseXlsxBufferToSheets(buf);
    expect(parsed.sheetNames).toEqual(['OPNAME', 'Rekap PU']);
    expect(parsed.matrices.OPNAME).toHaveLength(3);
    expect(parsed.matrices.OPNAME[1][0]).toBe('101');
    expect(parsed.matrices.OPNAME[1][2]).toBe('BUDI SANTOSO');
    expect(parsed.matrices['Rekap PU'][1]).toEqual([1, 'SUKARNO', 12]);
  });
});
