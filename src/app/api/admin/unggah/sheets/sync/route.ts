import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { jalankanAutoSyncGoogleSheets } from '@/lib/google-sheets-auto-sync';
import { buildShellMeta, loadServerState, saveConfigOnly } from '@/lib/server-store';

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const state = await loadServerState({ includeSnapshots: false });
  return NextResponse.json(
    {
      ok: true,
      shellMeta: buildShellMeta(state),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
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
      });
    }

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menjalankan sinkronisasi Google Spreadsheets.',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      sudahDitinjau?: boolean;
    } | null;
    const state = await loadServerState({ includeSnapshots: false });
    const prevLaporan = state.config.laporanSyncTerakhir;
    if (!prevLaporan) {
      return NextResponse.json({
        ok: true,
        shellMeta: buildShellMeta(state),
      });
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
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error ? err.message : 'Gagal memperbarui status tinjauan sync.',
      },
      { status: 500 }
    );
  }
}
