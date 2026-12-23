import { NextResponse } from 'next/server';
import { DEFAULT_TAMPILAN_KOLOM_USER } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, safeApiError } from '@/lib/logger';
import {
  getCachedRingkasBerkas,
  getCachedStats,
  getVersiAktifMeta,
  loadServerState,
} from '@/lib/server-store';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false });
    const daftarBerkas = getCachedRingkasBerkas(state);
    const stats = getCachedStats(state);
    const versiAktifObj = getVersiAktifMeta(
      state.riwayatUnggahan,
      state.config.versiUnggahanAktif
    );

    return NextResponse.json(
      {
        daftarBerkas,
        stats,
        bolehLihatKet: true,
        tampilanKolom: DEFAULT_TAMPILAN_KOLOM_USER,
        tabelPemetaanStatus: state.config.tabelPemetaanStatus,
        versiAktifObj,
        totalBerkas: daftarBerkas.length,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/pantau',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat data Pantau Berkas Admin.',
    });
  }
}
