import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * 1. Users — Disimpan non-destruktif untuk potensi multi-akun Admin SPP di masa depan
 */
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: varchar('username', { length: 64 }).notNull().unique(),
  pinHash: text('pin_hash').notNull(),
  nama: varchar('nama', { length: 160 }).notNull(),
  inisial: varchar('inisial', { length: 8 }).notNull(),
  role: varchar('role', { length: 24 }).notNull(), // 'ADMIN'
  label: varchar('label', { length: 160 }).notNull(),
  deskripsi: text('deskripsi').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/**
 * 2. Berkas — Data utama OPNAME + status pemetaan, kemunculan ganda, optimistic lock version & extra_data JSONB
 */
export const berkas = pgTable(
  'berkas',
  {
    id: varchar('id', { length: 120 }).primaryKey(),
    rowExcel: integer('row_excel'),
    noBerkas: varchar('no_berkas', { length: 64 }).notNull(),
    tahun: varchar('tahun', { length: 16 }).notNull(),
    berkas: varchar('berkas', { length: 80 }).notNull(),
    noBerkasUkur: varchar('no_berkas_ukur', { length: 120 }).notNull().default(''),
    nonUkur: varchar('non_ukur', { length: 120 }).notNull().default(''),
    nama: text('nama').notNull(),
    desa: varchar('desa', { length: 160 }).notNull().default(''),
    kecamatanAsli: varchar('kecamatan_asli', { length: 160 }).notNull().default(''),
    kecamatan: varchar('kecamatan', { length: 160 }).notNull().default('-'),
    permohonan: text('permohonan').notNull(),
    namaPU: varchar('nama_pu', { length: 160 }).notNull().default(''),
    tglSPKISO: varchar('tgl_spk_iso', { length: 32 }).notNull().default(''),
    tglSetorPUISO: varchar('tgl_setor_pu_iso', { length: 32 }).notNull().default(''),
    namaPG: varchar('nama_pg', { length: 160 }).notNull().default(''),
    korsubTematikISO: varchar('korsub_tematik_iso', { length: 32 }).notNull().default(''),
    korsubSurveiISO: varchar('korsub_survei_iso', { length: 32 }).notNull().default(''),
    kasiISO: varchar('kasi_iso', { length: 32 }).notNull().default(''),
    posisiAsli: varchar('posisi_asli', { length: 160 }).notNull().default(''),
    statusStandar: varchar('status_standar', { length: 64 }).notNull().default('Lainnya'),
    petugas: varchar('petugas', { length: 160 }).notNull().default('-'),
    tanggalPosisiISO: varchar('tanggal_posisi_iso', { length: 32 }),
    tanggalPosisiTeks: varchar('tanggal_posisi_teks', { length: 64 }).notNull().default('-'),
    keterangan: text('keterangan').notNull().default(''),
    alihmediaSU: varchar('alihmedia_su', { length: 160 }).notNull().default(''),
    tahunJanggal: boolean('tahun_janggal').notNull().default(false),
    catatanTahunJanggal: text('catatan_tahun_janggal').notNull().default(''),
    tanggalJanggal: boolean('tanggal_janggal').notNull().default(false),
    catatanTanggalJanggal: text('catatan_tanggal_janggal').notNull().default(''),
    berkasGanda: boolean('berkas_ganda').notNull().default(false),
    catatanGanda: text('catatan_ganda').notNull().default(''),
    kemunculanGanda: jsonb('kemunculan_ganda').notNull().default([]),
    tidakDiUnggahanTerakhir: boolean('tidak_di_unggahan_terakhir').notNull().default(false),
    tahapan: jsonb('tahapan').notNull().default([]),
    extraData: jsonb('extra_data').notNull().default({}),
    version: integer('version').notNull().default(1),
    updatedBy: varchar('updated_by', { length: 64 }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_berkas_status_standar').on(table.statusStandar),
    index('idx_berkas_kecamatan').on(table.kecamatan),
    index('idx_berkas_petugas').on(table.petugas),
    index('idx_berkas_no_tahun').on(table.noBerkas, table.tahun),
    index('idx_berkas_berkas').on(table.berkas),
    index('idx_berkas_tgl_posisi').on(table.tanggalPosisiISO),
    index('idx_berkas_updated_at').on(table.updatedAt),
  ]
);

/**
 * 3. Berkas Riwayat — Audit trail perubahan berkas (retensi otomatis 7 hari WIB)
 */
export const berkasRiwayat = pgTable(
  'berkas_riwayat',
  {
    id: serial('id').primaryKey(),
    berkasId: varchar('berkas_id', { length: 120 }).notNull(),
    diubahOleh: varchar('diubah_oleh', { length: 120 }).notNull(),
    peran: varchar('peran', { length: 24 }).notNull(),
    posisiLama: varchar('posisi_lama', { length: 160 }),
    posisiBaru: varchar('posisi_baru', { length: 160 }),
    statusLama: varchar('status_lama', { length: 64 }),
    statusBaru: varchar('status_baru', { length: 64 }),
    keterangan: text('keterangan').notNull().default(''),
    tanggalWib: varchar('tanggal_wib', { length: 10 }).notNull().default(''),
    aksi: varchar('aksi', { length: 32 }).notNull().default('UBAH'),
    sumber: varchar('sumber', { length: 32 }).notNull().default('SISTEM'),
    berkasLabel: varchar('berkas_label', { length: 120 }).notNull().default(''),
    namaPemohon: varchar('nama_pemohon', { length: 200 }).notNull().default(''),
    wilayah: varchar('wilayah', { length: 200 }).notNull().default(''),
    detailPerubahan: jsonb('detail_perubahan').notNull().default({}),
    waktu: timestamp('waktu', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_berkas_riwayat_berkas_waktu').on(table.berkasId, table.waktu),
    index('idx_berkas_riwayat_waktu').on(table.waktu),
    index('idx_berkas_riwayat_tanggal_wib').on(table.tanggalWib, table.waktu),
    index('idx_berkas_riwayat_sumber_aksi_tgl').on(table.sumber, table.aksi, table.tanggalWib),
  ]
);

/**
 * 4. Pengaturan Aplikasi — Pemetaan status, alias petugas, tampilan kolom user, dan versi aktif
 */
export const pengaturanAplikasi = pgTable('pengaturan_aplikasi', {
  key: varchar('key', { length: 120 }).primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/**
 * 5. Riwayat Snapshots — Cadangan versi impor Excel & rollback (payload terkompresi gzip-base64-v1)
 */
export const riwayatSnapshots = pgTable(
  'riwayat_snapshots',
  {
    id: varchar('id', { length: 120 }).primaryKey(),
    waktu: varchar('waktu', { length: 120 }).notNull(),
    namaFile: text('nama_file').notNull(),
    pengunggah: varchar('pengunggah', { length: 160 }).notNull(),
    jumlahValid: integer('jumlah_valid').notNull().default(0),
    daftarBerkasSnapshot: jsonb('daftar_berkas_snapshot').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_riwayat_snapshots_created_at').on(table.createdAt)]
);

/**
 * 6. Admin Sessions — Melacak sesi Admin SPP aktif untuk mendukung session revocation saat logout
 */
export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: varchar('id', { length: 64 }).primaryKey(), // jti (UUID)
    username: varchar('username', { length: 64 }).notNull(),
    ipAddress: varchar('ip_address', { length: 64 }).notNull().default(''),
    userAgent: varchar('user_agent', { length: 256 }).notNull().default(''),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_admin_sessions_expires_at').on(table.expiresAt)]
);

/**
 * 7. Rate Limits — Pembatas percobaan terdistribusi (lintas serverless instance Vercel)
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: varchar('key', { length: 160 }).primaryKey(),
    count: integer('count').notNull().default(0),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_rate_limits_reset_at').on(table.resetAt)]
);

/**
 * 8. Sync State — Revisi cache lintas-instance ('data_revision') & runtime metadata + distributed lock sync ('google_sheets')
 */
export const syncState = pgTable('sync_state', {
  key: varchar('key', { length: 64 }).primaryKey(),
  revision: integer('revision').notNull().default(1),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  lastPullText: varchar('last_pull_text', { length: 80 }),
  lastPushText: varchar('last_push_text', { length: 80 }),
  lastStatusMessage: varchar('last_status_message', { length: 240 }),
  lastContentHash: varchar('last_content_hash', { length: 128 }),
  lockOwner: varchar('lock_owner', { length: 120 }),
  lockExpiresAt: timestamp('lock_expires_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
