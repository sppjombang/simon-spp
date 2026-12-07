import { existsSync } from 'node:fs';
import { parseEnv } from '@neon/env';
import { defineConfig } from 'drizzle-kit';
import neonConfig from './neon';

if (!process.env.DATABASE_URL_UNPOOLED && !process.env.DATABASE_URL) {
  if (existsSync('.env.local') && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile('.env.local');
  } else if (existsSync('.env') && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile('.env');
  }
}

const dbUrl = process.env.DATABASE_URL_UNPOOLED
  ? parseEnv(neonConfig, ['DATABASE_URL_UNPOOLED']).postgres.databaseUrlUnpooled
  : process.env.DATABASE_URL || '';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: dbUrl,
  },
});
