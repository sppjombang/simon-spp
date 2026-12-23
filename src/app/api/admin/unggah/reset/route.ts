import { NextResponse } from 'next/server';
import {
  DEFAULT_NAMA_PETUGAS,
  DEFAULT_PEMETAAN_STATUS,
} from '@/data/constants';
import { DEFAULT_PETUGAS_DIKENAL } from '@/data/opname-seed';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import { hidrasiDataOpname } from '@/lib/opname-seed-loader';
import {
  buildShellMeta,
  getConfigOnly,
  logBerkasAudit,
  replaceAllBerkasTransactional,
} from '@/lib/server-store';
import type { RiwayatUnggahanItem } from '@/types/simon';

export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const config = await getConfigOnly();
    const nextPemetaan = structuredClone(DEFAULT_PEMETAAN_STATUS);
    const nextAlias = structuredClone(DEFAULT_NAMA_PETUGAS);
    const nextDikenal = [...DEFAULT_PETUGAS_DIKENAL];
    const nextBerkas = hidrasiDataOpname({
      tabelPemetaanStatus: nextPemetaan,
      tabelNamaPetugas: nextAlias,
      petugasDikenal: new Set(nextDikenal),
    });

    const nextRiwayat: RiwayatUnggahanItem[] = [
      {
        id: 'opname-bawaan',
        waktu: 'Data Awal Sheet OPNAME',
        namaFile: 'Opname Berkas SP 2026.xlsx (Sheet OPNAME)',
        pengunggah: 'Data Bawaan Excel',
        jumlahValid: nextBerkas.length,
        daftarBerkasSnapshot: nextBerkas,
      },
    ];

    const nextConfig = {
      ...config,
      tabelPemetaanStatus: nextPemetaan,
      tabelNamaPetugas: nextAlias,
      petugasDikenal: nextDikenal,
      versiUnggahanAktif: 'opname-bawaan',
    };

    const actor = auth.session.user?.username || 'admin';
    await replaceAllBerkasTransactional({
      config: nextConfig,
      daftarBerkas: nextBerkas,
      updatedBy: actor,
      resetSnapshotsTo: nextRiwayat,
    });

    await logBerkasAudit({
      berkasId: 'RESET_OPNAME',
      diubahOleh: actor,
      peran: 'ADMIN',
      keterangan: `Reset ke data bawaan OPNAME (${nextBerkas.length} berkas)`,
    });
    logInfo('admin.unggah.reset', { requestId, actor, jumlah: nextBerkas.length });

    const nextState = {
      config: nextConfig,
      daftarBerkas: nextBerkas,
      riwayatUnggahan: nextRiwayat.map((r) => ({
        ...r,
        punyaSnapshot: true,
        daftarBerkasSnapshot: [],
      })),
    };

    return NextResponse.json(
      {
        ok: true,
        jumlah: nextBerkas.length,
        versiUnggahanAktif: 'opname-bawaan',
        shellMeta: buildShellMeta(nextState),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah/reset',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal mereset data ke bawaan OPNAME.',
    });
  }
}
