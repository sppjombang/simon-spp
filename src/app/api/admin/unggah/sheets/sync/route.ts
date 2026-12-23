import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { jalankanAutoSyncGoogleSheets } from '@/lib/google-sheets-auto-sync';
import { createRequestId, safeApiError } from '@/lib/logger';
import { buildShellMeta, loadServerState, saveConfigOnly } from '@/lib/server-store';

export const maxDuration = 60;

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false });
    return NextResponse.json(
      {
        ok: true,
        shellMeta: buildShellMeta(state),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah/sheets/sync',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat status sinkronisasi Google Sheets.',
    });
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      force?: boolean;
    } | null;
    const force = Boolean(body?.force);
    const result = await jalankanAutoSyncGoogleSheets({
      force,
      trigger: force ? 'MANUAL' : 'AUTO',
    });

    if (!result.ok) {
      return NextResponse.json(result, {
        status: result.reason === 'unconfigured' ? 400 : 502,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah/sheets/sync',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal menjalankan sinkronisasi Google Spreadsheets.',
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      sudahDitinjau?: boolean;
    } | null;
    const state = await loadServerState({ includeSnapshots: false });
    const prevLaporan = state.config.laporanSyncTerakhir;
    if (!prevLaporan) {
      return NextResponse.json(
        {
          ok: true,
          shellMeta: buildShellMeta(state),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const nextConfig = {
      ...state.config,
      laporanSyncTerakhir: {
        ...prevLaporan,
        sudahDitinjau: body?.sudahDitinjau !== false,
      },
    };
    await saveConfigOnly(nextConfig);

    return NextResponse.json(
      {
        ok: true,
        shellMeta: buildShellMeta({ ...state, config: nextConfig }),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah/sheets/sync',
      method: 'PATCH',
      requestId,
      fallbackMessage: 'Gagal memperbarui status tinjauan sync.',
    });
  }
}
