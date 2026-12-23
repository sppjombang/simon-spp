import { NextResponse } from 'next/server';
import { createRequestId, safeApiError } from '@/lib/logger';
import {
  getCachedRingkasBerkas,
  getCachedStats,
  getVersiAktifMeta,
  loadServerState,
  maskBerkasForPublic,
} from '@/lib/server-store';
import { migrasiTampilanKolomUser } from '@/lib/storage';

export async function GET() {
  const requestId = createRequestId();
  try {
    const state = await loadServerState({ includeSnapshots: false });
    const tampilanKolom = migrasiTampilanKolomUser(
      state.config.tampilanKolomUser,
      state.config.izinKeterangan?.USER !== false
    );
    const bolehLihatKet = tampilanKolom.keterangan === true;
    const ringkas = getCachedRingkasBerkas(state);
    const daftarBerkas = maskBerkasForPublic(ringkas, bolehLihatKet);
    const stats = getCachedStats(state);
    const versiAktifObj = getVersiAktifMeta(
      state.riwayatUnggahan,
      state.config.versiUnggahanAktif
    );

    return NextResponse.json(
      {
        daftarBerkas,
        stats,
        versiAktifObj,
        bolehLihatKet,
        tampilanKolom,
        tabelPemetaanStatus: state.config.tabelPemetaanStatus,
        totalBerkas: daftarBerkas.length,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/beranda',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat data Beranda SIMON SPP.',
    });
  }
}
