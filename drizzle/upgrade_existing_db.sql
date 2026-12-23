-- Skrip migrasi idempoten untuk database Neon PostgreSQL yang SUDAH memiliki tabel lama
-- (users, berkas, berkas_riwayat, pengaturan_aplikasi, riwayat_snapshots).
-- Aman dijalankan ulang (CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- Untuk database baru yang masih kosong, gunakan `pnpm run db:migrate` (drizzle/0000_grey_wildside.sql).

ALTER TABLE "berkas"
  ADD COLUMN IF NOT EXISTS "kemunculan_ganda" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;

CREATE TABLE IF NOT EXISTS "admin_sessions" (
  "id" varchar(64) PRIMARY KEY NOT NULL,
  "username" varchar(64) NOT NULL,
  "ip_address" varchar(64) DEFAULT '' NOT NULL,
  "user_agent" varchar(256) DEFAULT '' NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "rate_limits" (
  "key" varchar(160) PRIMARY KEY NOT NULL,
  "count" integer DEFAULT 0 NOT NULL,
  "reset_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "sync_state" (
  "key" varchar(64) PRIMARY KEY NOT NULL,
  "revision" integer DEFAULT 1 NOT NULL,
  "last_sync_at" timestamp with time zone,
  "last_pull_text" varchar(80),
  "last_push_text" varchar(80),
  "last_status_message" varchar(240),
  "last_content_hash" varchar(128),
  "lock_owner" varchar(120),
  "lock_expires_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_admin_sessions_expires_at" ON "admin_sessions" USING btree ("expires_at");
CREATE INDEX IF NOT EXISTS "idx_berkas_status_standar" ON "berkas" USING btree ("status_standar");
CREATE INDEX IF NOT EXISTS "idx_berkas_kecamatan" ON "berkas" USING btree ("kecamatan");
CREATE INDEX IF NOT EXISTS "idx_berkas_petugas" ON "berkas" USING btree ("petugas");
CREATE INDEX IF NOT EXISTS "idx_berkas_no_tahun" ON "berkas" USING btree ("no_berkas","tahun");
CREATE INDEX IF NOT EXISTS "idx_berkas_berkas" ON "berkas" USING btree ("berkas");
CREATE INDEX IF NOT EXISTS "idx_berkas_tgl_posisi" ON "berkas" USING btree ("tanggal_posisi_iso");
CREATE INDEX IF NOT EXISTS "idx_berkas_updated_at" ON "berkas" USING btree ("updated_at");
CREATE INDEX IF NOT EXISTS "idx_berkas_riwayat_berkas_waktu" ON "berkas_riwayat" USING btree ("berkas_id","waktu");
CREATE INDEX IF NOT EXISTS "idx_berkas_riwayat_waktu" ON "berkas_riwayat" USING btree ("waktu");
CREATE INDEX IF NOT EXISTS "idx_rate_limits_reset_at" ON "rate_limits" USING btree ("reset_at");
CREATE INDEX IF NOT EXISTS "idx_riwayat_snapshots_created_at" ON "riwayat_snapshots" USING btree ("created_at");
