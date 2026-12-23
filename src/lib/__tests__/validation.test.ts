import { describe, expect, it } from 'vitest';
import {
  aturanBodySchema,
  createBerkasSchema,
  kolomPatchSchema,
  loginBodySchema,
  patchBerkasSchema,
} from '@/lib/validation';

describe('validation schemas (Zod)', () => {
  it('validates createBerkasSchema and rejects missing required fields or excessive lengths', () => {
    const ok = createBerkasSchema.safeParse({
      noBerkas: '1234',
      tahun: '2026',
      nama: 'AHMAD FAUZI',
      desa: 'MOJOAGUNG',
    });
    expect(ok.success).toBe(true);

    const missing = createBerkasSchema.safeParse({
      noBerkas: '',
      tahun: '2026',
      nama: 'AHMAD FAUZI',
    });
    expect(missing.success).toBe(false);

    const tooLong = createBerkasSchema.safeParse({
      noBerkas: 'x'.repeat(80),
      tahun: '2026',
      nama: 'AHMAD FAUZI',
    });
    expect(tooLong.success).toBe(false);
  });

  it('validates patchBerkasSchema quick modes and expectedVersion', () => {
    expect(
      patchBerkasSchema.safeParse({
        mode: 'quick_posisi',
        posisiAsli: 'LOKET',
        expectedVersion: 3,
      }).success
    ).toBe(true);

    expect(
      patchBerkasSchema.safeParse({
        mode: 'unknown_mode',
      }).success
    ).toBe(false);
  });

  it('validates login, aturan, and kolom payloads', () => {
    expect(loginBodySchema.safeParse({ username: 'admin', pin: '1234' }).success).toBe(true);
    expect(loginBodySchema.safeParse({ username: '' }).success).toBe(false);

    expect(
      aturanBodySchema.safeParse({
        tabelPemetaanStatus: [{ kodeExcel: 'LOKET', statusStandar: 'LOKET', keterangan: '' }],
        tabelNamaPetugas: [{ mentah: 'SOEKARNO', standar: 'SUKARNO' }],
      }).success
    ).toBe(true);

    expect(
      kolomPatchSchema.safeParse({
        tampilanKolomUser: { keterangan: false },
      }).success
    ).toBe(true);
  });
});
