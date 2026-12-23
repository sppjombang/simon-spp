import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, safeApiError } from '@/lib/logger';
import { buildShellMeta, listRiwayatMetadata, loadServerState } from '@/lib/server-store';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const [riwayatData, state] = await Promise.all([
      listRiwayatMetadata(),
      loadServerState({ includeSnapshots: false }),
    ]);

    return NextResponse.json(
      {
        riwayatUnggahan: riwayatData.riwayatUnggahan,
        versiUnggahanAktif: riwayatData.config.versiUnggahanAktif,
        shellMeta: buildShellMeta({
          ...state,
          riwayatUnggahan: riwayatData.riwayatUnggahan,
        }),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/riwayat',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat Riwayat Versi.',
    });
  }
}
