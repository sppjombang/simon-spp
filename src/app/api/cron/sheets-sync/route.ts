import { NextResponse } from 'next/server';
import { safeEqualStr } from '@/lib/auth';
import { RETENSI_RIWAYAT_HARI } from '@/lib/change-diff';
import { getCronSecret } from '@/lib/env';
import { jalankanAutoSyncGoogleSheets } from '@/lib/google-sheets-auto-sync';
import { createRequestId, logInfo, logWarn, safeApiError } from '@/lib/logger';
import { pruneExpiredBerkasAudit } from '@/lib/server-store';

export const maxDuration = 60;

export async function GET(request: Request) {
  const requestId = createRequestId();
  try {
    const expected = getCronSecret();
    if (!expected) {
      logWarn('cron.secret_unconfigured', { requestId });
      return NextResponse.json(
        { ok: false, message: 'CRON_SECRET belum dikonfigurasi.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const authHeader = request.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !(await safeEqualStr(token, expected))) {
      logWarn('cron.unauthorized', { requestId });
      return NextResponse.json(
        { ok: false, message: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const start = Date.now();
    const [result, auditPrunedCount] = await Promise.all([
      jalankanAutoSyncGoogleSheets({
        force: false,
        trigger: 'CRON',
      }),
      pruneExpiredBerkasAudit(RETENSI_RIWAYAT_HARI, { force: true }),
    ]);

    logInfo('cron.sheets_sync_completed', {
      requestId,
      ok: result.ok,
      skipped: Boolean(result.skipped),
      reason: result.reason ?? null,
      changed: Boolean(result.changed),
      auditPrunedCount,
      durationMs: Date.now() - start,
    });

    return NextResponse.json(
      {
        ok: result.ok,
        skipped: Boolean(result.skipped),
        reason: result.reason ?? null,
        changed: Boolean(result.changed),
        jumlahValid: result.jumlahValid ?? 0,
        auditPrunedCount,
        message: result.message ?? '',
      },
      { status: result.ok ? 200 : 502, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/cron/sheets-sync',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal menjalankan cron sinkronisasi Google Sheets.',
    });
  }
}
