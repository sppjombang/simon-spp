import { NextResponse } from 'next/server';
import { AKUN_PERAN, MAX_SNAPSHOTS } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  insertSnapshotOnly,
  loadServerState,
  logBerkasAudit,
} from '@/lib/server-store';
import { formatWaktuWib } from '@/lib/time-wib';

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false, bypassCache: true });
    const waktu = formatWaktuWib(new Date());
    const idBaru = `v-${Date.now()}`;

    const newSnapshot = {
      id: idBaru,
      waktu,
      namaFile: 'Simpan Cadangan Manual (Dashboard Admin)',
      pengunggah: `${AKUN_PERAN.ADMIN.nama} (Admin)`,
      jumlahValid: state.daftarBerkas.length,
      daftarBerkasSnapshot: state.daftarBerkas,
    };

    const nextConfig = { ...state.config, versiUnggahanAktif: idBaru };
    await insertSnapshotOnly(newSnapshot, {
      maxSnapshots: MAX_SNAPSHOTS,
      updateConfig: nextConfig,
    });

    const actor = auth.session.user?.username || 'admin';
    await logBerkasAudit({
      berkasId: 'SNAPSHOT',
      diubahOleh: actor,
      peran: 'ADMIN',
      keterangan: `Simpan cadangan manual ${idBaru} (${state.daftarBerkas.length} berkas)`,
    });
    logInfo('admin.riwayat.snapshot_created', {
      requestId,
      actor,
      versiId: idBaru,
      jumlahValid: state.daftarBerkas.length,
    });

    const nextState = {
      config: nextConfig,
      daftarBerkas: state.daftarBerkas,
      riwayatUnggahan: [
        { ...newSnapshot, punyaSnapshot: true, daftarBerkasSnapshot: [] },
        ...state.riwayatUnggahan,
      ].slice(0, MAX_SNAPSHOTS),
    };

    return NextResponse.json(
      {
        ok: true,
        versiUnggahanAktif: idBaru,
        shellMeta: buildShellMeta(nextState),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/riwayat/snapshot',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal menyimpan cadangan snapshot.',
    });
  }
}
