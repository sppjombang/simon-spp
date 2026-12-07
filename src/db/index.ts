import { neon } from '@neondatabase/serverless';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import * as schema from './schema';

export type SimonDb = NeonHttpDatabase<typeof schema>;

let cfWorkersChecked = false;
let cfWorkersEnvCache: Record<string, unknown> | null = null;
let cachedUrl: string | null = null;
let cachedDb: SimonDb | null = null;

function createDrizzleFromUrl(url: string): SimonDb {
  if (cachedDb && cachedUrl === url) return cachedDb;
  const sql = neon(url);
  cachedUrl = url;
  cachedDb = drizzle(sql, { schema });
  return cachedDb;
}

async function resolveDatabaseUrl(): Promise<string> {
  const nodeUrl = process.env.DATABASE_URL?.trim();
  if (nodeUrl) return nodeUrl;

  if (!cfWorkersChecked) {
    cfWorkersChecked = true;
    try {
      const modName = 'cloudflare:workers';
      const cfMod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ modName)) as {
        env?: Record<string, unknown>;
      };
      cfWorkersEnvCache = cfMod.env ?? null;
    } catch {
      cfWorkersEnvCache = null;
    }
  }

  const cfUrl = cfWorkersEnvCache?.DATABASE_URL;
  return typeof cfUrl === 'string' ? cfUrl.trim() : '';
}

/**
 * Mengembalikan instance Drizzle HTTP (pooled DATABASE_URL) secara sinkron dari process.env.
 */
export function getDb(): SimonDb | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  return createDrizzleFromUrl(url);
}

/**
 * Mengembalikan instance Drizzle HTTP (pooled DATABASE_URL) dari process.env maupun binding Cloudflare Workers.
 */
export async function getDbAsync(): Promise<SimonDb | null> {
  const url = await resolveDatabaseUrl();
  if (!url) return null;
  return createDrizzleFromUrl(url);
}
