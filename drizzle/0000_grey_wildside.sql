CREATE TABLE "admin_sessions" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"username" varchar(64) NOT NULL,
	"ip_address" varchar(64) DEFAULT '' NOT NULL,
	"user_agent" varchar(256) DEFAULT '' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "berkas" (
	"id" varchar(120) PRIMARY KEY NOT NULL,
	"row_excel" integer,
	"no_berkas" varchar(64) NOT NULL,
	"tahun" varchar(16) NOT NULL,
	"berkas" varchar(80) NOT NULL,
	"no_berkas_ukur" varchar(120) DEFAULT '' NOT NULL,
	"non_ukur" varchar(120) DEFAULT '' NOT NULL,
	"nama" text NOT NULL,
	"desa" varchar(160) DEFAULT '' NOT NULL,
	"kecamatan_asli" varchar(160) DEFAULT '' NOT NULL,
	"kecamatan" varchar(160) DEFAULT '-' NOT NULL,
	"permohonan" text NOT NULL,
	"nama_pu" varchar(160) DEFAULT '' NOT NULL,
	"tgl_spk_iso" varchar(32) DEFAULT '' NOT NULL,
	"tgl_setor_pu_iso" varchar(32) DEFAULT '' NOT NULL,
	"nama_pg" varchar(160) DEFAULT '' NOT NULL,
	"korsub_tematik_iso" varchar(32) DEFAULT '' NOT NULL,
	"korsub_survei_iso" varchar(32) DEFAULT '' NOT NULL,
	"kasi_iso" varchar(32) DEFAULT '' NOT NULL,
	"posisi_asli" varchar(160) DEFAULT '' NOT NULL,
	"status_standar" varchar(64) DEFAULT 'Lainnya' NOT NULL,
	"petugas" varchar(160) DEFAULT '-' NOT NULL,
	"tanggal_posisi_iso" varchar(32),
	"tanggal_posisi_teks" varchar(64) DEFAULT '-' NOT NULL,
	"keterangan" text DEFAULT '' NOT NULL,
	"alihmedia_su" varchar(160) DEFAULT '' NOT NULL,
	"tahun_janggal" boolean DEFAULT false NOT NULL,
	"catatan_tahun_janggal" text DEFAULT '' NOT NULL,
	"tanggal_janggal" boolean DEFAULT false NOT NULL,
	"catatan_tanggal_janggal" text DEFAULT '' NOT NULL,
	"berkas_ganda" boolean DEFAULT false NOT NULL,
	"catatan_ganda" text DEFAULT '' NOT NULL,
	"kemunculan_ganda" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tidak_di_unggahan_terakhir" boolean DEFAULT false NOT NULL,
	"tahapan" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extra_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" varchar(64),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "berkas_riwayat" (
	"id" serial PRIMARY KEY NOT NULL,
	"berkas_id" varchar(120) NOT NULL,
	"diubah_oleh" varchar(120) NOT NULL,
	"peran" varchar(24) NOT NULL,
	"posisi_lama" varchar(160),
	"posisi_baru" varchar(160),
	"status_lama" varchar(64),
	"status_baru" varchar(64),
	"keterangan" text DEFAULT '' NOT NULL,
	"waktu" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pengaturan_aplikasi" (
	"key" varchar(120) PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" varchar(160) PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "riwayat_snapshots" (
	"id" varchar(120) PRIMARY KEY NOT NULL,
	"waktu" varchar(120) NOT NULL,
	"nama_file" text NOT NULL,
	"pengunggah" varchar(160) NOT NULL,
	"jumlah_valid" integer DEFAULT 0 NOT NULL,
	"daftar_berkas_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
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
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" varchar(64) NOT NULL,
	"pin_hash" text NOT NULL,
	"nama" varchar(160) NOT NULL,
	"inisial" varchar(8) NOT NULL,
	"role" varchar(24) NOT NULL,
	"label" varchar(160) NOT NULL,
	"deskripsi" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE INDEX "idx_admin_sessions_expires_at" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_berkas_status_standar" ON "berkas" USING btree ("status_standar");--> statement-breakpoint
CREATE INDEX "idx_berkas_kecamatan" ON "berkas" USING btree ("kecamatan");--> statement-breakpoint
CREATE INDEX "idx_berkas_petugas" ON "berkas" USING btree ("petugas");--> statement-breakpoint
CREATE INDEX "idx_berkas_no_tahun" ON "berkas" USING btree ("no_berkas","tahun");--> statement-breakpoint
CREATE INDEX "idx_berkas_berkas" ON "berkas" USING btree ("berkas");--> statement-breakpoint
CREATE INDEX "idx_berkas_tgl_posisi" ON "berkas" USING btree ("tanggal_posisi_iso");--> statement-breakpoint
CREATE INDEX "idx_berkas_updated_at" ON "berkas" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "idx_berkas_riwayat_berkas_waktu" ON "berkas_riwayat" USING btree ("berkas_id","waktu");--> statement-breakpoint
CREATE INDEX "idx_berkas_riwayat_waktu" ON "berkas_riwayat" USING btree ("waktu");--> statement-breakpoint
CREATE INDEX "idx_rate_limits_reset_at" ON "rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "idx_riwayat_snapshots_created_at" ON "riwayat_snapshots" USING btree ("created_at");