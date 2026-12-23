import { NextResponse } from 'next/server';
import { AKUN_PERAN } from '@/data/constants';
import {
  buildSessionCookieOptions,
  checkLoginRateLimit,
  createSessionToken,
  extractClientIp,
  isSameOriginRequest,
  resetLoginRateLimit,
  verifyAdminCredentials,
} from '@/lib/auth';
import { createRequestId, logInfo, logWarn, safeApiError } from '@/lib/logger';
import { logBerkasAudit } from '@/lib/server-store';
import { loginBodySchema, parseJsonWithLimit } from '@/lib/validation';

export async function POST(request: Request) {
  const requestId = createRequestId();
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, message: 'Origin permintaan tidak diizinkan.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const ip = extractClientIp(request);
  const rate = await checkLoginRateLimit(ip);
  if (!rate.allowed) {
    logWarn('auth.login_rate_limited', { requestId, ip, retryAfterSec: rate.retryAfterSec });
    return NextResponse.json(
      {
        ok: false,
        message: `Terlalu banyak percobaan login. Coba lagi dalam ${rate.retryAfterSec} detik.`,
      },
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
    const { data } = await parseJsonWithLimit(request, loginBodySchema, {
      maxBytes: 16 * 1024,
      invalidMessage: 'Permintaan login tidak valid.',
    });
    const username = data.username.trim().toLowerCase();
    const secret = String(data.pin ?? data.password ?? '').trim();

    if (!(await verifyAdminCredentials(username, secret))) {
      logWarn('auth.login_failed', { requestId, ip, username });
      await logBerkasAudit({
        berkasId: 'AUTH',
        diubahOleh: username || 'unknown',
        peran: 'SYSTEM',
        keterangan: `Percobaan login Admin gagal dari IP ${ip}`,
      });
      return NextResponse.json(
        {
          ok: false,
          message: 'Username atau password salah.',
        },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    await resetLoginRateLimit(ip);
    const token = await createSessionToken(username, {
      ipAddress: ip,
      userAgent: request.headers.get('user-agent') || '',
    });
    const adminInfo = AKUN_PERAN.ADMIN;

    logInfo('auth.login_success', { requestId, ip, username });
    await logBerkasAudit({
      berkasId: 'AUTH',
      diubahOleh: username,
      peran: 'ADMIN',
      keterangan: `Login Admin SPP berhasil dari IP ${ip}`,
    });

    const response = NextResponse.json(
      {
        ok: true,
        peran: 'ADMIN' as const,
        user: {
          username,
          nama: adminInfo.nama,
          inisial: adminInfo.inisial,
          label: adminInfo.label,
          warnaDot: adminInfo.warnaDot,
          deskripsi: adminInfo.deskripsi,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );

    response.cookies.set({
      ...buildSessionCookieOptions(),
      value: token,
    });

    return response;
  } catch (err) {
    return safeApiError(err, {
      route: '/api/auth/login',
      method: 'POST',
      requestId,
      fallbackMessage: 'Permintaan login tidak valid.',
      status: 400,
    });
  }
}
