import 'server-only';
import { neon, Pool } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleHttp, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import {
  drizzle as drizzlePool,
  type NeonDatabase,
} from 'drizzle-orm/neon-serverless';
import { getDatabaseUrl } from '@/lib/env';
import * as schema from './schema';

export type SimonDb = NeonHttpDatabase<typeof schema>;
export type SimonTxDb = NeonDatabase<typeof schema>;

let cachedHttpUrl: string | null = null;
let cachedHttpDb: SimonDb | null = null;

function createHttpDrizzle(url: string): SimonDb {
  if (cachedHttpDb && cachedHttpUrl === url) return cachedHttpDb;
  const queryFn = neon(url);
  cachedHttpUrl = url;
  cachedHttpDb = drizzleHttp(queryFn, { schema });
  return cachedHttpDb;
}

/**
 * Mengembalikan instance Drizzle HTTP (pooled DATABASE_URL) untuk query cepat satu-shot.
 */
export function getDb(): SimonDb | null {
  const url = getDatabaseUrl();
  if (!url) return null;
  return createHttpDrizzle(url);
}

/**
 * Alias async yang dipertahankan agar kompatibel dengan pemanggil existing.
 */
export async function getDbAsync(): Promise<SimonDb | null> {
  return getDb();
}

/**
 * Menjalankan transaksi ACID interaktif via Neon WebSocket Pool untuk operasi bulk
 * (impor Excel, auto-sync, pulihkan snapshot, reset) agar atomik dan tidak melebihi
 * batas ukuran body HTTP tunggal.
 */
export async function withDbTransaction<T>(
  fn: (tx: SimonTxDb) => Promise<T>
): Promise<T> {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error('DATABASE_URL belum dikonfigurasi.');
  }
  const pool = new Pool({ connectionString: url });
  try {
    const db = drizzlePool(pool, { schema });
    return await db.transaction(async (tx) => fn(tx as unknown as SimonTxDb));
  } finally {
    await pool.end().catch(() => undefined);
  }
}

/**
 * Pemeriksaan kesehatan konektivitas PostgreSQL (`SELECT 1`) beserta latensi ms.
 */
export async function checkDbHealth(): Promise<{
  configured: boolean;
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const db = getDb();
  if (!db) {
    return { configured: false, ok: false, latencyMs: 0 };
  }
  const start = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    return { configured: true, ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Database ping failed',
    };
  }
}
