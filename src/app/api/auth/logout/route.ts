import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  extractClientIp,
  isSameOriginRequest,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';
import { createRequestId, logInfo } from '@/lib/logger';

export async function POST(request: Request) {
  const requestId = createRequestId();
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, message: 'Origin permintaan tidak diizinkan.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  await revokeSessionToken(token);
  logInfo('auth.logout', { requestId, ip: extractClientIp(request) });

  const response = NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  response.cookies.set({
    ...buildSessionCookieOptions(0),
    value: '',
  });
  return response;
}
