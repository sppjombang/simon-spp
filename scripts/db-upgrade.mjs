import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

function loadLocalEnv() {
  if (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) return;
  if (typeof process.loadEnvFile !== 'function') return;

  for (const filename of ['.env.local', '.env']) {
    const filePath = path.resolve(process.cwd(), filename);
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
      return;
    }
  }
}

function splitSqlStatements(sqlText, isDrizzleBreakpointFormat = false) {
  if (isDrizzleBreakpointFormat) {
    return sqlText
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const withoutLineComments = sqlText
    .split(/\r?\n/)
    .map((line) => (line.trimStart().startsWith('--') ? '' : line))
    .join('\n');

  return withoutLineComments
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  loadLocalEnv();

  const dbUrl = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || '').trim();
  if (!dbUrl) {
    console.error('[db:upgrade] DATABASE_URL atau DATABASE_URL_UNPOOLED belum diset di environment / .env.local.');
    process.exit(1);
  }

  const sql = neon(dbUrl);

  console.log('[db:upgrade] Memeriksa skema database Neon PostgreSQL...');
  const checkRows = await sql`SELECT to_regclass('public.berkas') AS berkas_table`;
  const hasExistingBerkas = Boolean(checkRows?.[0]?.berkas_table);

  const filesToRun = hasExistingBerkas
    ? [{ rel: 'drizzle/upgrade_existing_db.sql', drizzleFmt: false }]
    : [
        { rel: 'drizzle/0000_grey_wildside.sql', drizzleFmt: true },
        { rel: 'drizzle/upgrade_existing_db.sql', drizzleFmt: false },
      ];

  for (const fileSpec of filesToRun) {
    const sqlFilePath = path.resolve(process.cwd(), fileSpec.rel);
    if (!existsSync(sqlFilePath)) {
      console.error(`[db:upgrade] File SQL tidak ditemukan: ${fileSpec.rel}`);
      process.exit(1);
    }

    const rawSql = readFileSync(sqlFilePath, 'utf8');
    const statements = splitSqlStatements(rawSql, fileSpec.drizzleFmt);

    console.log(
      `[db:upgrade] Menjalankan ${statements.length} pernyataan dari ${fileSpec.rel}...`
    );

    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i];
      const preview = stmt.replace(/\s+/g, ' ').slice(0, 72);
      await sql(stmt, []);
      console.log(`  [${i + 1}/${statements.length}] OK: ${preview}${stmt.length > 72 ? '...' : ''}`);
    }
  }

  const tables = await sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'users',
        'berkas',
        'berkas_riwayat',
        'pengaturan_aplikasi',
        'riwayat_snapshots',
        'admin_sessions',
        'rate_limits',
        'sync_state'
      )
    ORDER BY table_name
  `;

  const newCols = await sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'berkas'
      AND column_name IN ('kemunculan_ganda', 'version')
    ORDER BY column_name
  `;

  const riwayatCols = await sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'berkas_riwayat'
      AND column_name IN (
        'tanggal_wib',
        'aksi',
        'sumber',
        'berkas_label',
        'nama_pemohon',
        'wilayah',
        'detail_perubahan'
      )
    ORDER BY column_name
  `;

  console.log('');
  console.log(`[db:upgrade] Selesai! Tabel terverifikasi (${tables.length}/8): ${tables.map((r) => r.table_name).join(', ')}`);
  console.log(`[db:upgrade] Kolom baru di "berkas" (${newCols.length}/2): ${newCols.map((r) => r.column_name).join(', ')}`);
  console.log(`[db:upgrade] Kolom audit di "berkas_riwayat" (${riwayatCols.length}/7): ${riwayatCols.map((r) => r.column_name).join(', ')}`);
}

main().catch((err) => {
  console.error('[db:upgrade] Gagal menjalankan migrasi:', err instanceof Error ? err.message : err);
  process.exit(1);
});
