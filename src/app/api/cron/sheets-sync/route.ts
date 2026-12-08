import { NextResponse } from 'next/server';
import { jalankanAutoSyncGoogleSheets } from '@/lib/google-sheets-auto-sync';

let cfCronChecked = false;
let cfCronSecretCache = '';

async function getCronSecret(): Promise<string> {
  const nodeSecret = process.env.CRON_SECRET?.trim();
  if (nodeSecret) return nodeSecret;

  if (!cfCronChecked) {
    cfCronChecked = true;
    try {
      const modName = 'cloudflare:workers';
      const cfMod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ modName)) as {
        env?: Record<string, unknown>;
      };
      const val = cfMod.env?.CRON_SECRET;
      cfCronSecretCache = typeof val === 'string' ? val.trim() : '';
    } catch {
      cfCronSecretCache = '';
    }
  }
  return cfCronSecretCache;
}

async function safeEqualSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

export async function GET(request: Request) {
  const expected = await getCronSecret();
  if (!expected) {
    return NextResponse.json(
      { ok: false, message: 'CRON_SECRET belum dikonfigurasi.' },
      { status: 401 }
    );
  }

  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !(await safeEqualSecret(token, expected))) {
    return NextResponse.json({ ok: false, message: 'Unauthorized' }, { status: 401 });
  }

  const result = await jalankanAutoSyncGoogleSheets({
    force: false,
    trigger: 'CRON',
  });

  return NextResponse.json(
    {
      ok: result.ok,
      skipped: Boolean(result.skipped),
      reason: result.reason ?? null,
      changed: Boolean(result.changed),
      jumlahValid: result.jumlahValid ?? 0,
      message: result.message ?? '',
    },
    { status: result.ok ? 200 : 502, headers: { 'Cache-Control': 'no-store' } }
  );
}
