import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const SESSION_COOKIE_NAME = 'simon_spp_session';
const DEV_FALLBACK_SESSION_SECRET = 'simon-spp-dev-secret-jombang-2026-change-in-prod';

function getProxySecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim() || '';
  if (envSecret.length >= 16) return envSecret;
  if (process.env.NODE_ENV !== 'production' && process.env.VERCEL !== '1') {
    return DEV_FALLBACK_SESSION_SECRET;
  }
  return '';
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function verifyTokenInProxy(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const secret = getProxySecret();
  if (!secret) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToUint8Array(sig);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      enc.encode(encoded)
    );
    if (!valid) return false;

    const payloadBytes = base64UrlToUint8Array(encoded);
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      role?: string;
      exp?: number;
    };
    return (
      payload.role === 'ADMIN' &&
      typeof payload.exp === 'number' &&
      payload.exp >= Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isAdmin = await verifyTokenInProxy(token);

  if (pathname.startsWith('/api/admin')) {
    if (!isAdmin) {
      return NextResponse.json(
        { ok: false, message: 'Akses ditolak. Silakan login sebagai Admin.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/admin')) {
    if (!isAdmin) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('next', `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*'],
};
