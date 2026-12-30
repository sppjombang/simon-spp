import { NextResponse } from 'next/server';
import { DEFAULT_SPK_MASTER_PU_BAKU } from '@/data/constants';
import { MASTER_PERMOHONAN } from '@/data/opname-seed';
import { requireAdmin } from '@/lib/auth';
import { normalisasiNamaTeks } from '@/lib/berkas-engine';
import { isTwoWayBridgeConfigured } from '@/lib/google-sheets-bridge';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  getConfigOnly,
  loadServerState,
  logBerkasAudit,
  saveConfigOnly,
} from '@/lib/server-store';
import { migrasiSpkConfig } from '@/lib/storage';
import { parseJsonWithLimit, spkConfigPutSchema } from '@/lib/validation';
import type { SpkExistingIndexItem } from '@/types/simon';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false });
    const spkConfig = migrasiSpkConfig(state.config.spkConfig);

    const puMap = new Map<string, string>();
    for (const pu of DEFAULT_SPK_MASTER_PU_BAKU) {
      const k = normalisasiNamaTeks(pu);
      if (k) puMap.set(k, pu);
    }
    const permMap = new Map<string, string>();
    for (const perm of MASTER_PERMOHONAN) {
      const k = normalisasiNamaTeks(perm);
      if (k) permMap.set(k, perm);
    }

    const existingIndex: SpkExistingIndexItem[] = [];
    for (const b of state.daftarBerkas) {
      existingIndex.push({
        id: b.id,
        noBerkas: b.noBerkas,
        tahun: b.tahun,
        berkas: b.berkas,
        ...(typeof b.rowExcel === 'number' ? { rowExcel: b.rowExcel } : {}),
        nama: b.nama,
        posisiAsli: b.posisiAsli,
        tglSPKISO: b.tglSPKISO,
      });

      const puNorm = normalisasiNamaTeks(b.namaPU || '');
      if (puNorm && !puMap.has(puNorm)) {
        puMap.set(puNorm, String(b.namaPU).trim());
      }
      const permNorm = normalisasiNamaTeks(b.permohonan || '');
      if (permNorm && permNorm !== '-' && !permMap.has(permNorm)) {
        permMap.set(permNorm, String(b.permohonan).trim());
      }
    }

    const masterPU = Array.from(puMap.values()).sort((a, b) => a.localeCompare(b, 'id'));
    const masterPermohonan = Array.from(permMap.values()).sort((a, b) =>
      a.localeCompare(b, 'id')
    );

    return NextResponse.json(
      {
        ok: true,
        spkConfig,
        googleSheet: state.config.googleSheet ?? null,
        twoWayReady: isTwoWayBridgeConfigured(state.config.googleSheet),
        masterPU,
        masterPermohonan,
        existingIndex,
        shellMeta: buildShellMeta(state),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/spk',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat data awal Input SPK.',
    });
  }
}

export async function PUT(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, spkConfigPutSchema, {
      maxBytes: 128 * 1024,
      invalidMessage: 'Payload kamus pemetaan SPK tidak valid.',
    });

    const config = await getConfigOnly();
    const spkConfig = migrasiSpkConfig(body);
    const nextConfig = {
      ...config,
      spkConfig,
    };
    const actor = auth.session.user?.username || 'admin';

    await Promise.all([
      saveConfigOnly(nextConfig),
      logBerkasAudit({
        berkasId: 'CONFIG_SPK',
        diubahOleh: actor,
        peran: 'ADMIN',
        keterangan: `Perbarui kamus pemetaan SPK (${spkConfig.pemetaanPU.length} PU, ${spkConfig.pemetaanPermohonan.length} permohonan)`,
      }),
    ]);

    logInfo('admin.spk_config.saved', {
      requestId,
      actor,
      puCount: spkConfig.pemetaanPU.length,
      permCount: spkConfig.pemetaanPermohonan.length,
    });

    return NextResponse.json(
      { ok: true, spkConfig },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/spk',
      method: 'PUT',
      requestId,
      fallbackMessage: 'Gagal menyimpan kamus pemetaan SPK.',
    });
  }
}
