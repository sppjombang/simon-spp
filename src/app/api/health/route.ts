import { NextResponse } from 'next/server';
import { checkDbHealth } from '@/db';
import { isProductionRuntime } from '@/lib/env';
import { formatWaktuWib } from '@/lib/time-wib';

export async function GET() {
  const db = await checkDbHealth();
  const isProd = isProductionRuntime();

  const healthy = db.configured ? db.ok : !isProd;
  const storage = db.configured ? 'postgresql' : isProd ? 'unconfigured' : 'local-file';

  return NextResponse.json(
    {
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      storage,
      database: {
        configured: db.configured,
        connected: db.ok,
        latencyMs: db.latencyMs,
      },
      timestampWib: formatWaktuWib(new Date()),
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    }
  );
}
