import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  getConfigOnly,
  loadServerState,
  logBerkasAudit,
  saveConfigOnly,
} from '@/lib/server-store';
import { migrasiTampilanKolomUser } from '@/lib/storage';
import { kolomPatchSchema, parseJsonWithLimit } from '@/lib/validation';
import type { TampilanKolomUser } from '@/types/simon';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false });
    const tampilanKolomUser = migrasiTampilanKolomUser(
      state.config.tampilanKolomUser,
      state.config.izinKeterangan?.USER !== false
    );
    return NextResponse.json(
      {
        izinKeterangan: {
          ADMIN: true,
          USER: tampilanKolomUser.keterangan,
        },
        tampilanKolomUser,
        shellMeta: buildShellMeta(state),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/kolom',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat pengaturan kolom.',
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, kolomPatchSchema, {
      maxBytes: 16 * 1024,
      invalidMessage: 'Payload pengaturan kolom tidak valid.',
    });
    const patch = body.tampilanKolomUser;
    const hasFieldPatch =
      Boolean(patch && typeof patch === 'object') &&
      (typeof patch?.keterangan === 'boolean' ||
        typeof patch?.lamaDiPosisiTerakhir === 'boolean' ||
        typeof patch?.statusStandar === 'boolean' ||
        typeof patch?.tulisanAsliPosisi === 'boolean');
    const hasUserVisible = typeof body.userVisible === 'boolean';

    if (!hasFieldPatch && !hasUserVisible) {
      return NextResponse.json(
        {
          ok: false,
          message: 'Minimal satu pengaturan tampilan kolom boolean harus diisi.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const config = await getConfigOnly();
    const cur = migrasiTampilanKolomUser(
      config.tampilanKolomUser,
      config.izinKeterangan?.USER !== false
    );
    const nextTampilan: TampilanKolomUser = {
      keterangan:
        typeof patch?.keterangan === 'boolean'
          ? patch.keterangan
          : hasUserVisible
          ? Boolean(body.userVisible)
          : cur.keterangan,
      lamaDiPosisiTerakhir:
        typeof patch?.lamaDiPosisiTerakhir === 'boolean'
          ? patch.lamaDiPosisiTerakhir
          : cur.lamaDiPosisiTerakhir,
      statusStandar:
        typeof patch?.statusStandar === 'boolean' ? patch.statusStandar : cur.statusStandar,
      tulisanAsliPosisi:
        typeof patch?.tulisanAsliPosisi === 'boolean'
          ? patch.tulisanAsliPosisi
          : cur.tulisanAsliPosisi,
    };

    const nextIzin = {
      ADMIN: true,
      USER: nextTampilan.keterangan,
    };

    await saveConfigOnly({
      ...config,
      izinKeterangan: nextIzin,
      tampilanKolomUser: nextTampilan,
    });

    const actor = auth.session.user?.username || 'admin';
    await logBerkasAudit({
      berkasId: 'CONFIG_KOLOM',
      diubahOleh: actor,
      peran: 'ADMIN',
      keterangan: `Perbarui tampilan kolom user: ${JSON.stringify(nextTampilan)}`,
    });
    logInfo('admin.kolom.updated', { requestId, actor, tampilanKolomUser: nextTampilan });

    return NextResponse.json(
      {
        ok: true,
        izinKeterangan: nextIzin,
        tampilanKolomUser: nextTampilan,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/kolom',
      method: 'PATCH',
      requestId,
      fallbackMessage: 'Gagal memperbarui pengaturan kolom.',
    });
  }
}
