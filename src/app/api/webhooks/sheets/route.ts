import { createHmac } from 'node:crypto';
import { NextResponse } from 'next/server';
import { checkRateLimit, extractClientIp, safeEqualStr } from '@/lib/auth';
import {
  evaluasiBerkasDenganAturan,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import { createRequestId, logInfo, logWarn, safeApiError } from '@/lib/logger';
import {
  findBerkasCandidatesForWebhook,
  getConfigOnly,
  logBerkasAudit,
  updateSyncRuntimeMeta,
  upsertSingleBerkas,
} from '@/lib/server-store';
import { formatWaktuWib, tahunSaatIniWib } from '@/lib/time-wib';
import { parseJsonWithLimit, webhookSheetsBodySchema } from '@/lib/validation';

const WEBHOOK_REPLAY_WINDOW_SEC = 300; // +-5 menit
const MAX_WEBHOOK_PER_MIN = 120;

function normKey(v: unknown): string {
  return String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

function parseNoDanTahun(rec: Record<string, unknown>): {
  noBerkas: string;
  tahun: string;
} {
  let noBerkas = String(rec.noBerkas || '').trim();
  let tahun = String(rec.tahun || '').trim();

  if (noBerkas.includes('/')) {
    const parts = noBerkas.split('/');
    noBerkas = parts[0].trim();
    if (!tahun) tahun = parts.slice(1).join('/').trim();
  }

  const combined =
    String(rec.berkas || '').trim() ||
    String(rec.noBerkasUkur || '').trim() ||
    String(rec.nonUkur || '').trim();

  if ((!noBerkas || !tahun) && combined) {
    if (combined.includes('/')) {
      const parts = combined.split('/');
      if (!noBerkas) noBerkas = parts[0].trim();
      if (!tahun) tahun = parts.slice(1).join('/').trim();
    } else if (!noBerkas) {
      noBerkas = combined;
    }
  }

  if (!tahun) tahun = String(tahunSaatIniWib());
  return { noBerkas: noBerkas.slice(0, 64), tahun: tahun.slice(0, 16) };
}

async function verifyWebhookAuth(
  request: Request,
  rawText: string,
  bodyToken: string | undefined,
  expectedToken: string,
  requestId: string
): Promise<{ ok: true; mode: 'hmac' | 'legacy' } | { ok: false; reason: string }> {
  if (!expectedToken) {
    return { ok: false, reason: 'bridge_unconfigured' };
  }

  const tsHeader = request.headers.get('x-simon-timestamp')?.trim() || '';
  const sigHeader = request.headers.get('x-simon-signature')?.trim() || '';

  if (tsHeader || sigHeader) {
    const tsSec = Number(tsHeader);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > WEBHOOK_REPLAY_WINDOW_SEC) {
      return { ok: false, reason: 'timestamp_expired' };
    }
    const expectedHex = createHmac('sha256', expectedToken)
      .update(`${tsSec}.${rawText}`)
      .digest('hex');
    const expectedSig = `sha256=${expectedHex}`;
    if (!(await safeEqualStr(sigHeader, expectedSig))) {
      return { ok: false, reason: 'invalid_hmac' };
    }
    return { ok: true, mode: 'hmac' };
  }

  // Fallback kompatibel mundur untuk Apps Script lama yang belum di-deploy ulang
  const incomingToken = typeof bodyToken === 'string' ? bodyToken.trim() : '';
  if (!incomingToken || !(await safeEqualStr(incomingToken, expectedToken))) {
    return { ok: false, reason: 'invalid_token' };
  }

  logWarn('webhook.legacy_token_auth', {
    requestId,
    hint: 'Deploy ulang template Apps Script terbaru untuk mengaktifkan HMAC-SHA256.',
  });
  return { ok: true, mode: 'legacy' };
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const ip = extractClientIp(request);

  const rate = await checkRateLimit('webhook-sheets', ip, MAX_WEBHOOK_PER_MIN, 60_000);
  if (!rate.allowed) {
    logWarn('webhook.rate_limited', { requestId, ip, retryAfterSec: rate.retryAfterSec });
    return NextResponse.json(
      { ok: false, message: 'Terlalu banyak permintaan webhook.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  try {
    const { rawText, data: body } = await parseJsonWithLimit(request, webhookSheetsBodySchema, {
      maxBytes: 256 * 1024,
      invalidMessage: 'Payload webhook tidak valid.',
    });

    const config = await getConfigOnly();
    const expectedToken = config.googleSheet?.bridgeToken || '';
    const authCheck = await verifyWebhookAuth(
      request,
      rawText,
      body.token,
      expectedToken,
      requestId
    );
    if (!authCheck.ok) {
      logWarn('webhook.unauthorized', { requestId, ip, reason: authCheck.reason });
      return NextResponse.json(
        { ok: false, message: 'Token atau tanda tangan webhook tidak valid.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (body.action !== 'upsert_row' || !body.record || typeof body.record !== 'object') {
      return NextResponse.json(
        { ok: false, message: 'Aksi webhook tidak didukung.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rec = body.record;
    const { noBerkas, tahun } = parseNoDanTahun(rec);
    const nama = String(rec.nama || '').trim().slice(0, 500);
    if (!noBerkas || !nama) {
      return NextResponse.json(
        { ok: false, message: 'Nomor berkas dan nama pemohon wajib terisi.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const targetBerkasKey = normKey(`${noBerkas}/${tahun}`);
    const targetUkurKey = normKey(rec.noBerkasUkur);
    const targetTahunKey = normKey(tahun);
    const rowExcel =
      typeof body.rowExcel === 'number' && Number.isFinite(body.rowExcel)
        ? body.rowExcel
        : typeof rec.rowExcel === 'number' && Number.isFinite(rec.rowExcel)
        ? rec.rowExcel
        : undefined;

    const { candidates, config: latestConfig } = await findBerkasCandidatesForWebhook({
      targetBerkasKey,
      targetUkurKey,
      targetTahunKey,
      noBerkas,
      tahun,
      rowExcel,
    });

    const cocokRekord = (b: {
      berkas: string;
      noBerkasUkur: string;
      nonUkur: string;
      tahun: string;
    }) =>
      normKey(b.berkas) === targetBerkasKey ||
      normKey(b.noBerkasUkur) === targetBerkasKey ||
      normKey(b.nonUkur) === targetBerkasKey ||
      Boolean(
        targetUkurKey &&
          normKey(b.tahun) === targetTahunKey &&
          normKey(b.noBerkasUkur) === targetUkurKey
      );

    let existing =
      rowExcel !== undefined
        ? candidates.find((b) => b.rowExcel === rowExcel && cocokRekord(b)) ?? null
        : null;
    if (!existing) {
      existing = candidates.find((b) => cocokRekord(b)) ?? null;
    }

    const ctx = {
      tabelPemetaanStatus: latestConfig.tabelPemetaanStatus,
      tabelNamaPetugas: latestConfig.tabelNamaPetugas,
      petugasDikenal: new Set(latestConfig.petugasDikenal),
    };

    const safeRowKey = rowExcel !== undefined ? String(rowExcel) : 'row';
    const safeNoKey = normKey(noBerkas).replace(/[^A-Z0-9_-]/g, '') || '0';
    const safeThnKey = normKey(tahun).replace(/[^A-Z0-9_-]/g, '') || '0';
    const deterministicId = `gs-${safeRowKey}-${safeNoKey}-${safeThnKey}`.slice(0, 120);

    const evaluated = evaluasiBerkasDenganAturan(
      {
        ...(existing || {
          id: deterministicId,
          alihmediaSU: '',
          catatanTahunJanggal: '',
          catatanTanggalJanggal: '',
          berkasGanda: false,
          catatanGanda: '',
          tidakDiUnggahanTerakhir: false,
        }),
        ...(rowExcel !== undefined ? { rowExcel } : {}),
        noBerkas,
        tahun,
        noBerkasUkur: String(rec.noBerkasUkur ?? existing?.noBerkasUkur ?? '').slice(0, 120),
        nonUkur: String(rec.nonUkur ?? existing?.nonUkur ?? '').slice(0, 120),
        nama,
        desa: String(rec.desa ?? existing?.desa ?? '').slice(0, 160),
        kecamatanAsli: String(rec.kecamatan ?? existing?.kecamatanAsli ?? '').slice(0, 160),
        permohonan: String(rec.permohonan ?? existing?.permohonan ?? '').slice(0, 500),
        namaPU: String(rec.namaPU ?? existing?.namaPU ?? '').slice(0, 160),
        tglSPKISO: String(rec.tglSPKISO ?? existing?.tglSPKISO ?? '').slice(0, 32),
        tglSetorPUISO: String(rec.tglSetorPUISO ?? existing?.tglSetorPUISO ?? '').slice(0, 32),
        namaPG: String(rec.namaPG ?? existing?.namaPG ?? '').slice(0, 160),
        korsubTematikISO: String(rec.korsubTematikISO ?? existing?.korsubTematikISO ?? '').slice(
          0,
          32
        ),
        korsubSurveiISO: String(rec.korsubSurveiISO ?? existing?.korsubSurveiISO ?? '').slice(0, 32),
        kasiISO: String(rec.kasiISO ?? existing?.kasiISO ?? '').slice(0, 32),
        posisiAsli: String(rec.posisiAsli ?? existing?.posisiAsli ?? '').slice(0, 160),
        tanggalPosisiISO: String(rec.tanggalPosisiISO ?? existing?.tanggalPosisiISO ?? '').slice(
          0,
          32
        ),
        keterangan: String(rec.keterangan ?? existing?.keterangan ?? '').slice(0, 4000),
      },
      ctx
    );

    const nextPetugasDikenal = [...latestConfig.petugasDikenal];
    let petugasDikenalBerubah = false;
    if (
      evaluated.statusStandar === 'Diproses SPP' &&
      evaluated.petugas !== '-' &&
      !nextPetugasDikenal.includes(evaluated.petugas)
    ) {
      nextPetugasDikenal.push(normalisasiNamaTeks(evaluated.petugas));
      petugasDikenalBerubah = true;
    }

    const waktu = formatWaktuWib(new Date());
    const statusMsg = `Webhook Sheets: ${evaluated.berkas} ${
      existing ? 'diperbarui' : 'ditambahkan'
    } (${waktu})`;
    const localFallbackConfig = {
      ...latestConfig,
      petugasDikenal: nextPetugasDikenal,
      ...(latestConfig.googleSheet
        ? {
            googleSheet: {
              ...latestConfig.googleSheet,
              terakhirTarik: waktu,
              statusSinkronTerakhir: statusMsg,
            },
          }
        : {}),
    };

    await Promise.all([
      upsertSingleBerkas(evaluated, {
        updateConfig: petugasDikenalBerubah
          ? { ...latestConfig, petugasDikenal: nextPetugasDikenal }
          : undefined,
        updatedBy: 'google-sheets-webhook',
      }),
      updateSyncRuntimeMeta(
        {
          lastPullText: waktu,
          lastStatusMessage: statusMsg,
        },
        localFallbackConfig
      ),
      logBerkasAudit({
        berkasId: evaluated.id,
        diubahOleh: 'google-sheets-webhook',
        peran: 'SYSTEM',
        posisiLama: existing?.posisiAsli ?? null,
        posisiBaru: evaluated.posisiAsli,
        statusLama: existing?.statusStandar ?? null,
        statusBaru: evaluated.statusStandar,
        keterangan: existing
          ? 'Sinkron edit dari Google Sheets'
          : 'Sinkron baris baru dari Google Sheets',
      }),
    ]);

    logInfo('webhook.sheets_applied', {
      requestId,
      authMode: authCheck.mode,
      action: existing ? 'updated' : 'inserted',
      berkas: evaluated.berkas,
    });

    return NextResponse.json(
      {
        ok: true,
        action: existing ? 'updated' : 'inserted',
        id: evaluated.id,
        berkas: evaluated.berkas,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/webhooks/sheets',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal memproses webhook Google Sheets.',
    });
  }
}
