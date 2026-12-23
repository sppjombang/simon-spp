import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { evaluasiSemuaBerkas } from '@/lib/berkas-engine';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  getSnapshotById,
  listRiwayatMetadata,
  logBerkasAudit,
  replaceAllBerkasTransactional,
} from '@/lib/server-store';
import { snapshotIdParamSchema } from '@/lib/validation';

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const parsedId = snapshotIdParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      return NextResponse.json(
        { ok: false, message: 'ID versi snapshot tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const id = parsedId.data;

    const [target, riwayatData] = await Promise.all([
      getSnapshotById(id),
      listRiwayatMetadata(),
    ]);

    if (
      !target ||
      !Array.isArray(target.daftarBerkasSnapshot) ||
      target.daftarBerkasSnapshot.length === 0
    ) {
      return NextResponse.json(
        { ok: false, message: 'Snapshot versi tersebut tidak ditemukan atau kosong.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ctx = {
      tabelPemetaanStatus: riwayatData.config.tabelPemetaanStatus,
      tabelNamaPetugas: riwayatData.config.tabelNamaPetugas,
      petugasDikenal: new Set(riwayatData.config.petugasDikenal),
    };
    const restored = evaluasiSemuaBerkas(structuredClone(target.daftarBerkasSnapshot), ctx);

    const nextConfig = { ...riwayatData.config, versiUnggahanAktif: target.id };
    const actor = auth.session.user?.username || 'admin';
    await replaceAllBerkasTransactional({
      config: nextConfig,
      daftarBerkas: restored,
      updatedBy: actor,
    });

    await logBerkasAudit({
      berkasId: 'SNAPSHOT_RESTORE',
      diubahOleh: actor,
      peran: 'ADMIN',
      keterangan: `Pulihkan data ke versi ${target.id} (${target.waktu}, ${restored.length} berkas)`,
    });
    logInfo('admin.riwayat.restored', {
      requestId,
      actor,
      versiId: target.id,
      jumlah: restored.length,
    });

    const nextState = {
      config: nextConfig,
      daftarBerkas: restored,
      riwayatUnggahan: riwayatData.riwayatUnggahan,
    };

    return NextResponse.json(
      {
        ok: true,
        versiUnggahanAktif: target.id,
        waktu: target.waktu,
        jumlah: restored.length,
        shellMeta: buildShellMeta(nextState),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/riwayat/[id]/pulihkan',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal memulihkan versi snapshot.',
    });
  }
}
