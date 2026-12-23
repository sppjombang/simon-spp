import { describe, expect, it } from 'vitest';
import {
  decryptSecretAtRest,
  encryptSecretAtRest,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from '@/lib/crypto-secret';
import { decodeSnapshotPayload, encodeSnapshotPayload, hasSnapshotPayload } from '@/lib/snapshot-codec';
import type { BerkasRecord } from '@/types/simon';

describe('crypto-secret & snapshot-codec', () => {
  it('encrypts and decrypts bridgeToken at rest while staying backward-compatible with plaintext', () => {
    const plain = 'simon_superSecretToken12345';
    const enc = encryptSecretAtRest(plain);
    expect(enc.startsWith('enc:v1:')).toBe(true);
    expect(enc).not.toContain(plain);
    expect(decryptSecretAtRest(enc)).toBe(plain);
    // Legacy plaintext tetap terbaca mulus
    expect(decryptSecretAtRest(plain)).toBe(plain);
  });

  it('hashes and verifies admin password with scrypt in constant time', () => {
    const hashed = hashPasswordScrypt('SppJombang2026!#');
    expect(hashed.startsWith('scrypt$')).toBe(true);
    expect(verifyPasswordScrypt('SppJombang2026!#', hashed)).toBe(true);
    expect(verifyPasswordScrypt('wrong-password', hashed)).toBe(false);
  });

  it('compresses snapshots with gzip-base64-v1 and decodes both compressed and legacy arrays', () => {
    const sample: BerkasRecord[] = [
      {
        id: 'op-1',
        noBerkas: '101',
        tahun: '2026',
        berkas: '101/2026',
        noBerkasUkur: '101/2026',
        nonUkur: '',
        nama: 'CONTOH PEMOHON',
        desa: 'DENANYAR',
        kecamatanAsli: 'JOMBANG',
        kecamatan: 'JOMBANG',
        permohonan: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
        namaPU: 'SUKARNO',
        tglSPKISO: '2026-01-10',
        tglSetorPUISO: '',
        namaPG: '',
        korsubTematikISO: '',
        korsubSurveiISO: '',
        kasiISO: '',
        posisiAsli: 'LOKET',
        statusStandar: 'LOKET',
        petugas: '-',
        tanggalPosisiISO: '2026-01-15',
        tanggalPosisiTeks: '15/01/2026',
        keterangan: '',
        alihmediaSU: '',
        tahunJanggal: false,
        catatanTahunJanggal: '',
        tanggalJanggal: false,
        catatanTanggalJanggal: '',
        berkasGanda: false,
        catatanGanda: '',
        tidakDiUnggahanTerakhir: false,
        tahapan: [{ judul: 'SPK', tanggal: '10/01/2026', janggal: false, info: 'ok' }],
      },
    ];

    const encoded = encodeSnapshotPayload(sample);
    expect(encoded.__codec).toBe('gzip-base64-v1');
    expect(encoded.count).toBe(1);
    expect(hasSnapshotPayload(encoded)).toBe(true);

    const decoded = decodeSnapshotPayload(encoded);
    expect(decoded).toHaveLength(1);
    expect(decoded[0].berkas).toBe('101/2026');
    expect(decoded[0].tahapan).toEqual([]);

    // Backward-compatible legacy array
    expect(hasSnapshotPayload(sample)).toBe(true);
    expect(decodeSnapshotPayload(sample)).toHaveLength(1);
    expect(hasSnapshotPayload([])).toBe(false);
  });
});
