import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { evaluasiSemuaBerkas } from '@/lib/berkas-engine';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  loadServerState,
  logBerkasAudit,
  replaceAllBerkasTransactional,
} from '@/lib/server-store';
import { aturanBodySchema, parseJsonWithLimit } from '@/lib/validation';

export const maxDuration = 60;

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false });
    return NextResponse.json(
      {
        tabelPemetaanStatus: state.config.tabelPemetaanStatus,
        tabelNamaPetugas: state.config.tabelNamaPetugas,
        shellMeta: buildShellMeta(state),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/aturan',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat aturan pemetaan.',
    });
  }
}

export async function PUT(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, aturanBodySchema, {
      maxBytes: 512 * 1024,
      invalidMessage: 'Payload aturan tidak valid.',
    });

    const state = await loadServerState({ includeSnapshots: false, bypassCache: true });
    const evaluated = evaluasiSemuaBerkas(state.daftarBerkas, {
      tabelPemetaanStatus: body.tabelPemetaanStatus,
      tabelNamaPetugas: body.tabelNamaPetugas,
      petugasDikenal: new Set(state.config.petugasDikenal),
    });

    const nextConfig = {
      ...state.config,
      tabelPemetaanStatus: body.tabelPemetaanStatus,
      tabelNamaPetugas: body.tabelNamaPetugas,
    };

    const actor = auth.session.user?.username || 'admin';
    await replaceAllBerkasTransactional({
      config: nextConfig,
      daftarBerkas: evaluated,
      updatedBy: actor,
    });

    await logBerkasAudit({
      berkasId: 'CONFIG_ATURAN',
      diubahOleh: actor,
      peran: 'ADMIN',
      keterangan: `Perbarui aturan (${body.tabelPemetaanStatus.length} pemetaan status, ${body.tabelNamaPetugas.length} alias petugas)`,
    });
    logInfo('admin.aturan.updated', {
      requestId,
      actor,
      pemetaanCount: body.tabelPemetaanStatus.length,
      aliasCount: body.tabelNamaPetugas.length,
    });

    const nextState = {
      config: nextConfig,
      daftarBerkas: evaluated,
      riwayatUnggahan: state.riwayatUnggahan,
    };

    return NextResponse.json(
      {
        ok: true,
        tabelPemetaanStatus: body.tabelPemetaanStatus,
        tabelNamaPetugas: body.tabelNamaPetugas,
        shellMeta: buildShellMeta(nextState),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/aturan',
      method: 'PUT',
      requestId,
      fallbackMessage: 'Gagal menyimpan aturan.',
    });
  }
}
