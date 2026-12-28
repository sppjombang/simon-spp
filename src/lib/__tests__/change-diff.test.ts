import { describe, expect, it } from 'vitest';
import {
  bangunPerbandinganLengkap,
  buatRingkasanBerkasAudit,
  buatSnapshotAuditBerkas,
  dapatDiUndo,
  hitungDiffBerkas,
  normalisasiDetailPerubahan,
  RETENSI_RIWAYAT_HARI,
} from '@/lib/change-diff';
import {
  batasRetensiAuditWib,
  formatJamWib,
  formatTanggalLengkapWib,
  geserHariWibISO,
} from '@/lib/time-wib';
import { perubahanQuerySchema } from '@/lib/validation';
import type { BerkasRecord } from '@/types/simon';

function buatSampleBerkas(overrides: Partial<BerkasRecord> = {}): BerkasRecord {
  return {
    id: 'web-test-1',
    noBerkas: '1234',
    tahun: '2026',
    berkas: '1234/2026',
    noBerkasUkur: '1234/2026',
    nonUkur: '',
    nama: 'BUDI SANTOSO',
    desa: 'KATEMAS',
    kecamatanAsli: 'KUDU',
    kecamatan: 'KUDU',
    permohonan: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
    namaPU: 'SUPRIYANTO',
    tglSPKISO: '2026-12-01',
    tglSetorPUISO: '2026-12-10',
    namaPG: 'ALIFIA',
    korsubTematikISO: '',
    korsubSurveiISO: '',
    kasiISO: '',
    posisiAsli: 'DWI',
    statusStandar: 'Diproses SPP',
    petugas: 'DWI',
    tanggalPosisiISO: '2026-12-20',
    tanggalPosisiTeks: '20/12/2026',
    keterangan: 'Menunggu tanda tangan',
    alihmediaSU: '',
    tahunJanggal: false,
    catatanTahunJanggal: '',
    tanggalJanggal: false,
    catatanTanggalJanggal: '',
    berkasGanda: false,
    catatanGanda: '',
    tidakDiUnggahanTerakhir: false,
    tahapan: [],
    version: 1,
    ...overrides,
  };
}

describe('change-diff & 7-day WIB audit retention', () => {
  it('hanya mengembalikan kolom yang berubah beserta format tanggal Indonesia', () => {
    const lama = buatSampleBerkas();
    const baru = buatSampleBerkas({
      posisiAsli: 'LOKET',
      statusStandar: 'LOKET',
      tanggalPosisiISO: '2026-12-28',
      keterangan: 'Siap diserahkan ke loket',
    });

    const diffs = hitungDiffBerkas(lama, baru);
    expect(diffs).toEqual([
      { field: 'posisiAsli', label: 'Posisi', lama: 'DWI', baru: 'LOKET' },
      { field: 'statusStandar', label: 'Status', lama: 'Diproses SPP', baru: 'LOKET' },
      {
        field: 'tanggalPosisiISO',
        label: 'Tanggal Posisi',
        lama: '20/12/2026',
        baru: '28/12/2026',
      },
      {
        field: 'keterangan',
        label: 'Keterangan',
        lama: 'Menunggu tanda tangan',
        baru: 'Siap diserahkan ke loket',
      },
    ]);
  });

  it('mengembalikan array kosong jika tidak ada perubahan field', () => {
    const lama = buatSampleBerkas();
    const baru = buatSampleBerkas();
    expect(hitungDiffBerkas(lama, baru)).toEqual([]);
  });

  it('membentuk ringkasan snapshot berkas untuk aksi TAMBAH dan HAPUS', () => {
    const rec = buatSampleBerkas({ keterangan: '' });
    const ringkasan = buatRingkasanBerkasAudit(rec);
    expect(ringkasan['No. Berkas']).toBe('1234/2026');
    expect(ringkasan['Nama Pemohon']).toBe('BUDI SANTOSO');
    expect(ringkasan['Wilayah']).toBe('KATEMAS, KUDU');
    expect(ringkasan['Tanggal Posisi']).toBe('20/12/2026');
    expect(ringkasan['Keterangan']).toBeUndefined();
  });

  it('menormalkan detail legacy dari posisiLama/Baru ketika detail_perubahan kosong', () => {
    const detail = normalisasiDetailPerubahan({
      rawDetail: {},
      aksi: 'UBAH',
      posisiLama: 'DWI',
      posisiBaru: 'PAK HARI',
      statusLama: 'Diproses SPP',
      statusBaru: 'Diproses SPP',
      keterangan: 'quick_posisi',
    });
    expect(detail.mode).toBe('quick_posisi');
    expect(detail.fields).toEqual([
      { field: 'posisiAsli', label: 'Posisi', lama: 'DWI', baru: 'PAK HARI' },
    ]);
  });

  it('menghitung jendela retensi 7 hari WIB secara deterministik lintas tengah malam UTC', () => {
    // 2026-12-27 18:30 UTC == 2026-12-28 01:30 WIB
    const utcLateNight = new Date('2026-12-27T18:30:00.000Z');
    const bounds = batasRetensiAuditWib(RETENSI_RIWAYAT_HARI, utcLateNight);

    expect(bounds.hariIniISO).toBe('2026-12-28');
    // 7 hari inklusif: 22, 23, 24, 25, 26, 27, 28
    expect(bounds.cutoffDateISO).toBe('2026-12-22');
    // 2026-12-22 00:00:00 WIB == 2026-12-21 17:00:00 UTC
    expect(bounds.cutoffUtc.toISOString()).toBe('2026-12-21T17:00:00.000Z');
    expect(geserHariWibISO(-1, utcLateNight)).toBe('2026-12-27');
    expect(formatJamWib(utcLateNight)).toBe('01:30 WIB');
    expect(formatTanggalLengkapWib('2026-12-28')).toBe('Senin, 28 Desember 2026');
  });

  it('memvalidasi query parameter /api/admin/perubahan dengan Zod', () => {
    const ok = perubahanQuerySchema.safeParse({
      dari: '2026-12-22',
      sampai: '2026-12-28',
      aksi: 'UBAH',
      q: '1234',
      page: '2',
      limit: '50',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.page).toBe(2);
      expect(ok.data.aksi).toBe('UBAH');
    }

    const bad = perubahanQuerySchema.safeParse({ dari: '28-12-2026' });
    expect(bad.success).toBe(false);
  });

  it('membuat snapshot audit lengkap tanpa menyertakan tahapan dan kemunculanGanda', () => {
    const rec = buatSampleBerkas({
      rowExcel: 42,
      alihmediaSU: 'SU-001',
      tahapan: [
        { judul: 'SPK', tanggal: '01/12/2026', iso: '2026-12-01', janggal: false, info: 'OK' },
      ],
      kemunculanGanda: [
        {
          rowExcel: 42,
          berkas: '1234/2026',
          nama: 'BUDI SANTOSO',
          desa: 'KATEMAS',
          kecamatan: 'KUDU',
          permohonan: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
          namaPU: 'SUPRIYANTO',
          namaPG: 'ALIFIA',
          posisiAsli: 'DWI',
          tanggalPosisiISO: '2026-12-20',
          tanggalPosisiTeks: '20/12/2026',
          keterangan: '',
          terpilih: true,
        },
      ],
    });

    const snap = buatSnapshotAuditBerkas(rec);
    expect(snap.id).toBe('web-test-1');
    expect(snap.rowExcel).toBe(42);
    expect(snap.noBerkas).toBe('1234');
    expect(snap.nama).toBe('BUDI SANTOSO');
    expect(snap.desa).toBe('KATEMAS');
    expect(snap.kecamatanAsli).toBe('KUDU');
    expect(snap.posisiAsli).toBe('DWI');
    expect(snap.tanggalPosisiISO).toBe('2026-12-20');
    expect(snap.alihmediaSU).toBe('SU-001');
    expect('tahapan' in snap).toBe(false);
    expect('kemunculanGanda' in snap).toBe(false);
  });

  it('membangun perbandingan lengkap 19 kolom untuk UBAH, TAMBAH, HAPUS, dan fallback legacy', () => {
    const sebelum = buatSnapshotAuditBerkas(buatSampleBerkas());
    const sesudah = buatSnapshotAuditBerkas(
      buatSampleBerkas({
        posisiAsli: 'PAK HARI',
        tanggalPosisiISO: '2026-12-28',
      })
    );

    const ubah = bangunPerbandinganLengkap({
      aksi: 'UBAH',
      detailPerubahan: {
        mode: 'quick_posisi',
        fields: [],
        snapshotSebelum: sebelum,
        snapshotSesudah: sesudah,
      },
    });
    expect(ubah.hasFullSnapshot).toBe(true);
    expect(ubah.rows).toHaveLength(19);
    const changed = ubah.rows.filter((r) => r.berubah);
    expect(changed).toEqual([
      { field: 'posisiAsli', label: 'Posisi', lama: 'DWI', baru: 'PAK HARI', berubah: true },
      {
        field: 'tanggalPosisiISO',
        label: 'Tanggal Posisi',
        lama: '20/12/2026',
        baru: '28/12/2026',
        berubah: true,
      },
    ]);

    const tambah = bangunPerbandinganLengkap({
      aksi: 'TAMBAH',
      detailPerubahan: {
        fields: [],
        snapshotSebelum: null,
        snapshotSesudah: sesudah,
      },
    });
    expect(tambah.hasFullSnapshot).toBe(true);
    expect(tambah.rows.every((r) => r.lama === '-')).toBe(true);
    expect(tambah.rows.find((r) => r.field === 'nama')?.berubah).toBe(true);
    expect(tambah.rows.find((r) => r.field === 'nonUkur')?.berubah).toBe(false);

    const hapus = bangunPerbandinganLengkap({
      aksi: 'HAPUS',
      detailPerubahan: {
        fields: [],
        snapshotSebelum: sebelum,
        snapshotSesudah: null,
      },
    });
    expect(hapus.hasFullSnapshot).toBe(true);
    expect(hapus.rows.every((r) => r.baru === '-')).toBe(true);
    expect(hapus.rows.find((r) => r.field === 'nama')?.berubah).toBe(true);
    expect(hapus.rows.find((r) => r.field === 'kasiISO')?.berubah).toBe(false);

    const legacy = bangunPerbandinganLengkap({
      aksi: 'UBAH',
      detailPerubahan: {
        fields: [{ field: 'posisiAsli', label: 'Posisi', lama: 'DWI', baru: 'LOKET' }],
      },
    });
    expect(legacy.hasFullSnapshot).toBe(false);
    expect(legacy.rows).toEqual([
      { field: 'posisiAsli', label: 'Posisi', lama: 'DWI', baru: 'LOKET', berubah: true },
    ]);
  });

  it('menentukan status dapatDiUndo dengan tepat untuk snapshot lengkap, legacy, dan entri sudah di-undo', () => {
    const snap = buatSnapshotAuditBerkas(buatSampleBerkas());

    expect(
      dapatDiUndo({
        aksi: 'UBAH',
        detailPerubahan: { fields: [], snapshotSebelum: snap, snapshotSesudah: snap },
      })
    ).toBe(true);

    expect(
      dapatDiUndo({
        aksi: 'HAPUS',
        detailPerubahan: { fields: [], snapshotSebelum: snap, snapshotSesudah: null },
      })
    ).toBe(true);

    expect(
      dapatDiUndo({
        aksi: 'TAMBAH',
        detailPerubahan: { fields: [], snapshotSebelum: null, snapshotSesudah: snap },
      })
    ).toBe(true);

    // Entri sudah pernah di-undo harus ditolak
    expect(
      dapatDiUndo({
        aksi: 'UBAH',
        detailPerubahan: {
          fields: [],
          snapshotSebelum: snap,
          undoneAtISO: '2026-12-28T07:40:00.000Z',
          undoneBy: 'admin',
          undoAuditId: 99,
        },
      })
    ).toBe(false);

    // Entri legacy tanpa snapshot harus ditolak
    expect(
      dapatDiUndo({
        aksi: 'UBAH',
        detailPerubahan: { fields: [{ field: 'posisiAsli', label: 'Posisi', lama: 'A', baru: 'B' }] },
      })
    ).toBe(false);
    expect(
      dapatDiUndo({
        aksi: 'HAPUS',
        detailPerubahan: { fields: [] },
      })
    ).toBe(false);
    expect(
      dapatDiUndo({
        aksi: 'TAMBAH',
        detailPerubahan: { fields: [] },
      })
    ).toBe(false);
  });

  it('menjaga metadata snapshot dan undo saat normalisasiDetailPerubahan dijalankan', () => {
    const snap = buatSnapshotAuditBerkas(buatSampleBerkas());
    const detail = normalisasiDetailPerubahan({
      rawDetail: {
        mode: 'edit_berkas',
        fields: [{ field: 'posisiAsli', label: 'Posisi', lama: 'DWI', baru: 'LOKET' }],
        snapshotSebelum: snap,
        snapshotSesudah: snap,
        isUndo: true,
        undoFromAuditId: 12,
        undoneAtISO: '2026-12-28T08:00:00.000Z',
        undoneBy: 'admin',
        undoAuditId: 15,
      },
      aksi: 'UBAH',
    });

    expect(detail.snapshotSebelum?.id).toBe('web-test-1');
    expect(detail.snapshotSesudah?.id).toBe('web-test-1');
    expect(detail.isUndo).toBe(true);
    expect(detail.undoFromAuditId).toBe(12);
    expect(detail.undoneAtISO).toBe('2026-12-28T08:00:00.000Z');
    expect(detail.undoneBy).toBe('admin');
    expect(detail.undoAuditId).toBe(15);
  });
});
