import 'server-only';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { and, desc, eq, gte, ilike, inArray, lt, lte, ne, or, sql } from 'drizzle-orm';
import { MAX_SNAPSHOTS } from '@/data/constants';
import { getDb, withDbTransaction, type SimonDb, type SimonTxDb } from '@/db';
import {
  berkas,
  berkasRiwayat,
  pengaturanAplikasi,
  riwayatSnapshots,
  syncState,
} from '@/db/schema';
import { evaluasiBerkasDenganAturan, evaluasiSemuaBerkas, hitungStatistikData } from '@/lib/berkas-engine';
import {
  buatRingkasanBerkasAudit,
  buatSnapshotAuditBerkas,
  dapatDiUndo,
  formatBerkasLabel,
  formatWilayahRingkas,
  normalisasiDetailPerubahan,
  RETENSI_RIWAYAT_HARI,
  SUMBER_AUDIT_KELOLA,
} from '@/lib/change-diff';
import { decryptSecretAtRest, encryptSecretAtRest } from '@/lib/crypto-secret';
import { getDatabaseUrl, isProductionRuntime } from '@/lib/env';
import { DatabaseUnavailableError, logError, logWarn } from '@/lib/logger';
import {
  decodeSnapshotPayload,
  encodeSnapshotPayload,
  hasSnapshotPayload,
} from '@/lib/snapshot-codec';
import {
  buatDefaultConfig,
  buatDefaultState,
  migrasiConfigPemetaan,
  migrasiGoogleSheetConfig,
  migrasiIzinKeterangan,
  migrasiLaporanSync,
  migrasiSpkConfig,
  migrasiTampilanKolomUser,
} from '@/lib/storage';
import { batasRetensiAuditWib, formatJamWib, tanggalHariIniWibISO } from '@/lib/time-wib';
import type {
  AksiPerubahanKelola,
  BerkasRecord,
  DetailPerubahanKelola,
  GoogleSheetConfig,
  KemunculanGandaItem,
  PersistedAppState,
  RingkasanPerubahanHari,
  RingkasanPerubahanPeriode,
  RiwayatPerubahanItem,
  RiwayatUnggahanItem,
  SimonConfig,
  StatistikData,
} from '@/types/simon';

const DATA_DIR = path.join(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'simon-spp-state.json');
const AUDIT_FILE = path.join(DATA_DIR, 'simon-spp-audit.json');

const SYNC_KEY_REVISION = 'data_revision';
const SYNC_KEY_SHEETS = 'google_sheets';

export interface LoadedServerState extends PersistedAppState {
  source: 'postgresql' | 'local-file' | 'default';
  snapshotsLoaded?: boolean;
  revision?: number;
}

export interface RiwayatMetadataItem extends Omit<RiwayatUnggahanItem, 'daftarBerkasSnapshot'> {
  punyaSnapshot: boolean;
  daftarBerkasSnapshot: BerkasRecord[];
}

export interface SyncRuntimeMetaPatch {
  lastSyncAt?: Date | null;
  lastPullText?: string | null;
  lastPushText?: string | null;
  lastStatusMessage?: string | null;
  lastContentHash?: string | null;
}

const globalForCache = globalThis as unknown as {
  __simonServerStateCache?: LoadedServerState;
  __simonAuditLastPruneWibDay?: string;
};

const statsWeakCache = new WeakMap<BerkasRecord[], StatistikData>();
const ringkasWeakCache = new WeakMap<BerkasRecord[], BerkasRecord[]>();

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; cause?: { code?: string }; message?: string };
  const code = e.code || e.cause?.code || '';
  return code === '42P01' || /relation ".*" does not exist/i.test(e.message || '');
}

export function ringkasDaftarBerkasUntukList(list: BerkasRecord[]): BerkasRecord[] {
  const cached = ringkasWeakCache.get(list);
  if (cached) return cached;
  const ringkas = list.map((b) => (b.tahapan && b.tahapan.length > 0 ? { ...b, tahapan: [] } : b));
  ringkasWeakCache.set(list, ringkas);
  return ringkas;
}

export function getCachedStats(state: PersistedAppState): StatistikData {
  const cached = statsWeakCache.get(state.daftarBerkas);
  if (cached) return cached;
  const computed = hitungStatistikData(state.daftarBerkas);
  statsWeakCache.set(state.daftarBerkas, computed);
  return computed;
}

export function getCachedRingkasBerkas(state: LoadedServerState): BerkasRecord[] {
  return ringkasDaftarBerkasUntukList(state.daftarBerkas);
}

export function invalidateServerStateCache(): void {
  globalForCache.__simonServerStateCache = undefined;
}

function normalizeConfig(rawCfg?: Partial<SimonConfig>): SimonConfig {
  const config = buatDefaultConfig();
  if (!rawCfg) return config;
  if (rawCfg.izinKeterangan) {
    config.izinKeterangan = migrasiIzinKeterangan(rawCfg.izinKeterangan);
  }
  config.tampilanKolomUser = migrasiTampilanKolomUser(
    rawCfg.tampilanKolomUser,
    config.izinKeterangan.USER
  );
  config.izinKeterangan = {
    ADMIN: true,
    USER: config.tampilanKolomUser.keterangan,
  };
  if (Array.isArray(rawCfg.tabelPemetaanStatus) && rawCfg.tabelPemetaanStatus.length > 0) {
    config.tabelPemetaanStatus = migrasiConfigPemetaan(rawCfg.tabelPemetaanStatus);
  }
  if (Array.isArray(rawCfg.tabelNamaPetugas)) {
    config.tabelNamaPetugas = rawCfg.tabelNamaPetugas;
  }
  if (Array.isArray(rawCfg.petugasDikenal)) {
    config.petugasDikenal = rawCfg.petugasDikenal;
  }
  if (rawCfg.versiUnggahanAktif) {
    config.versiUnggahanAktif = rawCfg.versiUnggahanAktif;
  }
  const gs = migrasiGoogleSheetConfig(rawCfg.googleSheet);
  if (gs) {
    if (gs.bridgeToken) {
      gs.bridgeToken = decryptSecretAtRest(gs.bridgeToken);
    }
    config.googleSheet = gs;
  }
  const laporanSync = migrasiLaporanSync(rawCfg.laporanSyncTerakhir);
  if (laporanSync) {
    config.laporanSyncTerakhir = laporanSync;
  }
  config.spkConfig = migrasiSpkConfig(rawCfg.spkConfig);
  return config;
}

function serializeConfigForStorage(config: SimonConfig): SimonConfig {
  const cloned = structuredClone(config);
  if (cloned.googleSheet?.bridgeToken) {
    cloned.googleSheet.bridgeToken = encryptSecretAtRest(cloned.googleSheet.bridgeToken);
  }
  return cloned;
}

function mergeSyncRowIntoConfig(
  config: SimonConfig,
  syncRow?: typeof syncState.$inferSelect
): SimonConfig {
  if (!syncRow || !config.googleSheet) return config;
  const gs: GoogleSheetConfig = { ...config.googleSheet };
  if (syncRow.lastPullText) gs.terakhirTarik = syncRow.lastPullText;
  if (syncRow.lastPushText) gs.terakhirKirim = syncRow.lastPushText;
  if (syncRow.lastStatusMessage) gs.statusSinkronTerakhir = syncRow.lastStatusMessage;
  if (syncRow.lastSyncAt) gs.lastAutoSyncAtISO = syncRow.lastSyncAt.toISOString();
  if (syncRow.lastContentHash) gs.lastSyncedContentHash = syncRow.lastContentHash;
  return { ...config, googleSheet: gs };
}

function sortRiwayatUnggahan<T extends { id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.id.startsWith('v-') ? Number(a.id.slice(2)) || 0 : 0;
    const tb = b.id.startsWith('v-') ? Number(b.id.slice(2)) || 0 : 0;
    return tb - ta;
  });
}

function mapDbRowToBerkas(row: typeof berkas.$inferSelect): BerkasRecord {
  const kemunculan = Array.isArray(row.kemunculanGanda)
    ? (row.kemunculanGanda as KemunculanGandaItem[])
    : undefined;
  return {
    id: row.id,
    rowExcel: row.rowExcel ?? undefined,
    noBerkas: row.noBerkas,
    tahun: row.tahun,
    berkas: row.berkas,
    noBerkasUkur: row.noBerkasUkur,
    nonUkur: row.nonUkur,
    nama: row.nama,
    desa: row.desa,
    kecamatanAsli: row.kecamatanAsli,
    kecamatan: row.kecamatan,
    permohonan: row.permohonan,
    namaPU: row.namaPU,
    tglSPKISO: row.tglSPKISO,
    tglSetorPUISO: row.tglSetorPUISO,
    namaPG: row.namaPG,
    korsubTematikISO: row.korsubTematikISO,
    korsubSurveiISO: row.korsubSurveiISO,
    kasiISO: row.kasiISO,
    posisiAsli: row.posisiAsli,
    statusStandar: row.statusStandar,
    petugas: row.petugas,
    tanggalPosisiISO: row.tanggalPosisiISO,
    tanggalPosisiTeks: row.tanggalPosisiTeks,
    keterangan: row.keterangan,
    alihmediaSU: row.alihmediaSU,
    tahunJanggal: row.tahunJanggal,
    catatanTahunJanggal: row.catatanTahunJanggal,
    tanggalJanggal: row.tanggalJanggal,
    catatanTanggalJanggal: row.catatanTanggalJanggal,
    berkasGanda: row.berkasGanda,
    catatanGanda: row.catatanGanda,
    ...(kemunculan && kemunculan.length > 0 ? { kemunculanGanda: kemunculan } : {}),
    tidakDiUnggahanTerakhir: row.tidakDiUnggahanTerakhir,
    tahapan: Array.isArray(row.tahapan) ? (row.tahapan as BerkasRecord['tahapan']) : [],
    version: row.version ?? 1,
  };
}

function toDbBerkasRow(b: BerkasRecord, updatedBy?: string | null) {
  return {
    id: b.id.slice(0, 120),
    rowExcel: b.rowExcel ?? null,
    noBerkas: String(b.noBerkas || '-').slice(0, 64),
    tahun: String(b.tahun || '-').slice(0, 16),
    berkas: String(b.berkas || `${b.noBerkas}/${b.tahun}`).slice(0, 80),
    noBerkasUkur: String(b.noBerkasUkur || '').slice(0, 120),
    nonUkur: String(b.nonUkur || '').slice(0, 120),
    nama: String(b.nama || '(Tanpa Nama)'),
    desa: String(b.desa || '').slice(0, 160),
    kecamatanAsli: String(b.kecamatanAsli || '').slice(0, 160),
    kecamatan: String(b.kecamatan || '-').slice(0, 160),
    permohonan: String(b.permohonan || '-'),
    namaPU: String(b.namaPU || '').slice(0, 160),
    tglSPKISO: String(b.tglSPKISO || '').slice(0, 32),
    tglSetorPUISO: String(b.tglSetorPUISO || '').slice(0, 32),
    namaPG: String(b.namaPG || '').slice(0, 160),
    korsubTematikISO: String(b.korsubTematikISO || '').slice(0, 32),
    korsubSurveiISO: String(b.korsubSurveiISO || '').slice(0, 32),
    kasiISO: String(b.kasiISO || '').slice(0, 32),
    posisiAsli: String(b.posisiAsli || '').slice(0, 160),
    statusStandar: String(b.statusStandar || 'Lainnya').slice(0, 64),
    petugas: String(b.petugas || '-').slice(0, 160),
    tanggalPosisiISO: b.tanggalPosisiISO ? String(b.tanggalPosisiISO).slice(0, 32) : null,
    tanggalPosisiTeks: String(b.tanggalPosisiTeks || '-').slice(0, 64),
    keterangan: String(b.keterangan || ''),
    alihmediaSU: String(b.alihmediaSU || '').slice(0, 160),
    tahunJanggal: Boolean(b.tahunJanggal),
    catatanTahunJanggal: String(b.catatanTahunJanggal || ''),
    tanggalJanggal: Boolean(b.tanggalJanggal),
    catatanTanggalJanggal: String(b.catatanTanggalJanggal || ''),
    berkasGanda: Boolean(b.berkasGanda),
    catatanGanda: String(b.catatanGanda || ''),
    kemunculanGanda: Array.isArray(b.kemunculanGanda) ? b.kemunculanGanda : [],
    tidakDiUnggahanTerakhir: Boolean(b.tidakDiUnggahanTerakhir),
    tahapan: b.tahapan || [],
    ...(updatedBy !== undefined ? { updatedBy: updatedBy ? updatedBy.slice(0, 64) : null } : {}),
  };
}

async function readDbRevision(db: SimonDb): Promise<number | null> {
  try {
    const rows = await db
      .select({ revision: syncState.revision })
      .from(syncState)
      .where(eq(syncState.key, SYNC_KEY_REVISION))
      .limit(1);
    return rows[0]?.revision ?? 0;
  } catch (err) {
    if (isMissingRelationError(err)) {
      logWarn('db.sync_state_missing', { hint: 'Jalankan pnpm run db:migrate' });
      return null;
    }
    throw err;
  }
}

async function bumpDbRevision(dbOrTx: SimonDb | SimonTxDb): Promise<void> {
  try {
    await dbOrTx
      .insert(syncState)
      .values({ key: SYNC_KEY_REVISION, revision: 1, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: syncState.key,
        set: {
          revision: sql`${syncState.revision} + 1`,
          updatedAt: new Date(),
        },
      });
  } catch (err) {
    if (isMissingRelationError(err)) {
      logWarn('db.sync_state_missing_on_bump', { hint: 'Jalankan pnpm run db:migrate' });
      return;
    }
    throw err;
  }
}

async function readSyncSheetsRow(
  db: SimonDb
): Promise<typeof syncState.$inferSelect | undefined> {
  try {
    const rows = await db
      .select()
      .from(syncState)
      .where(eq(syncState.key, SYNC_KEY_SHEETS))
      .limit(1);
    return rows[0];
  } catch (err) {
    if (isMissingRelationError(err)) return undefined;
    throw err;
  }
}

async function readLocalStateFile(): Promise<LoadedServerState> {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    if (Array.isArray(parsed.daftarBerkas) && parsed.daftarBerkas.length > 0) {
      const config = normalizeConfig(parsed.config);
      const ctx = {
        tabelPemetaanStatus: config.tabelPemetaanStatus,
        tabelNamaPetugas: config.tabelNamaPetugas,
        petugasDikenal: new Set(config.petugasDikenal),
      };
      const daftarBerkas = evaluasiSemuaBerkas(parsed.daftarBerkas, ctx);
      const riwayatUnggahan = Array.isArray(parsed.riwayatUnggahan)
        ? parsed.riwayatUnggahan
        : [];
      return {
        config,
        daftarBerkas,
        riwayatUnggahan,
        source: 'local-file',
        snapshotsLoaded: true,
      };
    }
  } catch {
    // fallback dev lokal ke default opname
  }

  const def = buatDefaultState();
  return { ...def, source: 'default', snapshotsLoaded: true };
}

async function writeLocalStateFile(state: PersistedAppState): Promise<'local-file'> {
  if (isProductionRuntime() || process.cwd().startsWith('/var/task')) {
    throw new DatabaseUnavailableError(
      'Database PostgreSQL wajib dikonfigurasi (DATABASE_URL) pada environment production.'
    );
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  const persisted: PersistedAppState = {
    ...state,
    config: serializeConfigForStorage(state.config),
  };
  await fs.writeFile(tmpFile, JSON.stringify(persisted), 'utf8');
  await fs.rename(tmpFile, STATE_FILE);
  globalForCache.__simonServerStateCache = {
    ...state,
    source: 'local-file',
    snapshotsLoaded: true,
  };
  return 'local-file';
}

function buildConfigFromRows(
  cfgRows: { key: string; value: unknown }[],
  syncRow?: typeof syncState.$inferSelect
): SimonConfig {
  const cfgMap = new Map(cfgRows.map((r) => [r.key, r.value]));
  const base = normalizeConfig(cfgMap.get('simon_config') as Partial<SimonConfig> | undefined);
  return mergeSyncRowIntoConfig(base, syncRow);
}

/**
 * Mengambil hanya konfigurasi aplikasi & metadata sync (2 baris kecil, tanpa load tabel berkas).
 */
export async function getConfigOnly(): Promise<SimonConfig> {
  const db = getDb();
  if (db) {
    try {
      const [cfgRows, syncRow] = await Promise.all([
        db.select().from(pengaturanAplikasi).where(eq(pengaturanAplikasi.key, 'simon_config')),
        readSyncSheetsRow(db),
      ]);
      return buildConfigFromRows(cfgRows, syncRow);
    } catch (err) {
      logError('db.get_config_failed', err);
      throw new DatabaseUnavailableError('Gagal membaca konfigurasi dari PostgreSQL.', err);
    }
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError('DATABASE_URL belum dikonfigurasi di environment production.');
  }

  const local = await readLocalStateFile();
  return local.config;
}

/**
 * Mengambil state aplikasi secara aman lintas-instance:
 * - Memvalidasi revisi DB (~50 byte PK lookup) sebelum memakai cache in-memory read-only.
 * - Fail-fast dengan DatabaseUnavailableError di production jika PostgreSQL error (tidak pernah fallback ke seed palsu).
 * - Secara default TIDAK mengunduh blob payload riwayat_snapshots (hemat egress).
 */
export async function loadServerState(options?: {
  includeSnapshots?: boolean;
  bypassCache?: boolean;
}): Promise<LoadedServerState> {
  const includeSnapshots = options?.includeSnapshots === true;
  const bypassCache = options?.bypassCache === true;
  const existingCache = globalForCache.__simonServerStateCache;

  const db = getDb();
  if (db) {
    try {
      if (!bypassCache && existingCache && existingCache.source === 'postgresql') {
        const currentRev = await readDbRevision(db);
        if (
          currentRev !== null &&
          existingCache.revision !== undefined &&
          existingCache.revision === currentRev &&
          (!includeSnapshots || existingCache.snapshotsLoaded === true)
        ) {
          return existingCache;
        }
      }

      const [rev, cfgRows, syncRow, berkasRows, snapRows] = await Promise.all([
        readDbRevision(db),
        db.select().from(pengaturanAplikasi).where(eq(pengaturanAplikasi.key, 'simon_config')),
        readSyncSheetsRow(db),
        db.select().from(berkas),
        includeSnapshots
          ? db.select().from(riwayatSnapshots)
          : db
              .select({
                id: riwayatSnapshots.id,
                waktu: riwayatSnapshots.waktu,
                namaFile: riwayatSnapshots.namaFile,
                pengunggah: riwayatSnapshots.pengunggah,
                jumlahValid: riwayatSnapshots.jumlahValid,
                punyaSnapshot: sql<boolean>`(${riwayatSnapshots.daftarBerkasSnapshot} IS NOT NULL AND ${riwayatSnapshots.daftarBerkasSnapshot}::text <> '[]')`,
              })
              .from(riwayatSnapshots),
      ]);

      const config = buildConfigFromRows(cfgRows, syncRow);
      const ctx = {
        tabelPemetaanStatus: config.tabelPemetaanStatus,
        tabelNamaPetugas: config.tabelNamaPetugas,
        petugasDikenal: new Set(config.petugasDikenal),
      };

      // Jika database benar-benar baru / kosong (belum ada berkas & belum ada simon_config),
      // tampilkan seed awal agar instalasi perdana tetap berjalan.
      if (berkasRows.length === 0 && cfgRows.length === 0) {
        const def = buatDefaultState();
        return {
          ...def,
          source: 'default',
          snapshotsLoaded: true,
        };
      }

      const rawBerkas = berkasRows.map(mapDbRowToBerkas);
      const daftarBerkas = evaluasiSemuaBerkas(rawBerkas, ctx);
      const riwayatUnggahan: RiwayatUnggahanItem[] = sortRiwayatUnggahan(
        snapRows.map((s) => {
          if ('daftarBerkasSnapshot' in s) {
            const decoded = decodeSnapshotPayload(s.daftarBerkasSnapshot);
            return {
              id: s.id,
              waktu: s.waktu,
              namaFile: s.namaFile,
              pengunggah: s.pengunggah,
              jumlahValid: s.jumlahValid,
              punyaSnapshot: decoded.length > 0,
              daftarBerkasSnapshot: decoded,
            };
          }
          return {
            id: s.id,
            waktu: s.waktu,
            namaFile: s.namaFile,
            pengunggah: s.pengunggah,
            jumlahValid: s.jumlahValid,
            punyaSnapshot: Boolean(s.punyaSnapshot),
            daftarBerkasSnapshot: [],
          };
        })
      );

      const result: LoadedServerState = {
        config,
        daftarBerkas,
        riwayatUnggahan,
        source: 'postgresql',
        snapshotsLoaded: includeSnapshots,
        revision: rev ?? undefined,
      };
      if (rev !== null) {
        globalForCache.__simonServerStateCache = result;
      }
      return result;
    } catch (err) {
      logError('db.load_server_state_failed', err, { includeSnapshots });
      throw new DatabaseUnavailableError('Gagal memuat data dari database PostgreSQL.', err);
    }
  }

  if (isProductionRuntime() || Boolean(getDatabaseUrl())) {
    throw new DatabaseUnavailableError(
      'DATABASE_URL belum dikonfigurasi di environment production.'
    );
  }

  if (!bypassCache && existingCache && existingCache.source === 'local-file') {
    return existingCache;
  }

  const localState = await readLocalStateFile();
  globalForCache.__simonServerStateCache = localState;
  return localState;
}

/**
 * Mengambil 1 berkas secara langsung dari Postgres tanpa membaca seluruh tabel.
 */
export async function getSingleBerkasById(id: string): Promise<{
  berkas: BerkasRecord | null;
  config: SimonConfig;
  source: 'postgresql' | 'local-file' | 'default';
}> {
  const db = getDb();
  if (db) {
    try {
      const [cfgRows, syncRow, rows] = await Promise.all([
        db.select().from(pengaturanAplikasi).where(eq(pengaturanAplikasi.key, 'simon_config')),
        readSyncSheetsRow(db),
        db.select().from(berkas).where(eq(berkas.id, id)).limit(1),
      ]);
      const config = buildConfigFromRows(cfgRows, syncRow);
      if (rows.length === 0) {
        return { berkas: null, config, source: 'postgresql' };
      }
      const evaluated = evaluasiBerkasDenganAturan(mapDbRowToBerkas(rows[0]), {
        tabelPemetaanStatus: config.tabelPemetaanStatus,
        tabelNamaPetugas: config.tabelNamaPetugas,
        petugasDikenal: new Set(config.petugasDikenal),
      });
      return { berkas: evaluated, config, source: 'postgresql' };
    } catch (err) {
      logError('db.get_single_berkas_failed', err, { id });
      throw new DatabaseUnavailableError('Gagal membaca detail berkas dari PostgreSQL.', err);
    }
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError('DATABASE_URL belum dikonfigurasi di environment production.');
  }

  const local = await loadServerState({ includeSnapshots: false });
  return {
    berkas: local.daftarBerkas.find((b) => b.id === id) ?? null,
    config: local.config,
    source: local.source,
  };
}

/**
 * Mencari kandidat berkas untuk webhook Google Sheets menggunakan query terindeks (maks 20 baris),
 * bukan menarik seluruh tabel berkas.
 */
export async function findBerkasCandidatesForWebhook(params: {
  targetBerkasKey: string;
  targetUkurKey: string;
  targetTahunKey: string;
  noBerkas: string;
  tahun: string;
  rowExcel?: number;
}): Promise<{
  candidates: BerkasRecord[];
  config: SimonConfig;
  source: 'postgresql' | 'local-file' | 'default';
}> {
  const db = getDb();
  if (db) {
    try {
      const conditions = [
        sql`UPPER(REPLACE(${berkas.berkas}, ' ', '')) = ${params.targetBerkasKey}`,
        sql`UPPER(REPLACE(${berkas.noBerkasUkur}, ' ', '')) = ${params.targetBerkasKey}`,
        sql`UPPER(REPLACE(${berkas.nonUkur}, ' ', '')) = ${params.targetBerkasKey}`,
        and(eq(berkas.noBerkas, params.noBerkas), eq(berkas.tahun, params.tahun)),
      ];
      if (params.targetUkurKey) {
        conditions.push(
          and(
            sql`UPPER(REPLACE(${berkas.tahun}, ' ', '')) = ${params.targetTahunKey}`,
            sql`UPPER(REPLACE(${berkas.noBerkasUkur}, ' ', '')) = ${params.targetUkurKey}`
          )
        );
      }
      if (params.rowExcel !== undefined) {
        conditions.push(eq(berkas.rowExcel, params.rowExcel));
      }

      const [cfgRows, syncRow, rows] = await Promise.all([
        db.select().from(pengaturanAplikasi).where(eq(pengaturanAplikasi.key, 'simon_config')),
        readSyncSheetsRow(db),
        db
          .select()
          .from(berkas)
          .where(or(...conditions))
          .limit(20),
      ]);

      const config = buildConfigFromRows(cfgRows, syncRow);
      const ctx = {
        tabelPemetaanStatus: config.tabelPemetaanStatus,
        tabelNamaPetugas: config.tabelNamaPetugas,
        petugasDikenal: new Set(config.petugasDikenal),
      };
      return {
        candidates: evaluasiSemuaBerkas(rows.map(mapDbRowToBerkas), ctx),
        config,
        source: 'postgresql',
      };
    } catch (err) {
      logError('db.find_webhook_candidates_failed', err);
      throw new DatabaseUnavailableError('Gagal mencari berkas untuk webhook.', err);
    }
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError('DATABASE_URL belum dikonfigurasi di environment production.');
  }

  const local = await loadServerState({ includeSnapshots: false });
  return {
    candidates: local.daftarBerkas,
    config: local.config,
    source: local.source,
  };
}

/**
 * Mengambil metadata daftar riwayat versi TANPA mengunduh payload JSONB snapshot (hemat egress 99%).
 */
export async function listRiwayatMetadata(): Promise<{
  riwayatUnggahan: RiwayatMetadataItem[];
  config: SimonConfig;
  source: 'postgresql' | 'local-file' | 'default';
}> {
  const db = getDb();
  if (db) {
    try {
      const [cfgRows, syncRow, snapRows] = await Promise.all([
        db.select().from(pengaturanAplikasi).where(eq(pengaturanAplikasi.key, 'simon_config')),
        readSyncSheetsRow(db),
        db
          .select({
            id: riwayatSnapshots.id,
            waktu: riwayatSnapshots.waktu,
            namaFile: riwayatSnapshots.namaFile,
            pengunggah: riwayatSnapshots.pengunggah,
            jumlahValid: riwayatSnapshots.jumlahValid,
            punyaSnapshot: sql<boolean>`(${riwayatSnapshots.daftarBerkasSnapshot} IS NOT NULL AND ${riwayatSnapshots.daftarBerkasSnapshot}::text <> '[]')`,
          })
          .from(riwayatSnapshots)
          .orderBy(desc(riwayatSnapshots.createdAt)),
      ]);
      const config = buildConfigFromRows(cfgRows, syncRow);
      const riwayatUnggahan: RiwayatMetadataItem[] = sortRiwayatUnggahan(
        snapRows.map((s) => ({
          id: s.id,
          waktu: s.waktu,
          namaFile: s.namaFile,
          pengunggah: s.pengunggah,
          jumlahValid: s.jumlahValid,
          punyaSnapshot: Boolean(s.punyaSnapshot),
          daftarBerkasSnapshot: [],
        }))
      );
      return { riwayatUnggahan, config, source: 'postgresql' };
    } catch (err) {
      logError('db.list_riwayat_metadata_failed', err);
      throw new DatabaseUnavailableError('Gagal memuat daftar riwayat versi.', err);
    }
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError('DATABASE_URL belum dikonfigurasi di environment production.');
  }

  const local = await loadServerState({ includeSnapshots: true });
  return {
    riwayatUnggahan: local.riwayatUnggahan.map((r) => ({
      id: r.id,
      waktu: r.waktu,
      namaFile: r.namaFile,
      pengunggah: r.pengunggah,
      jumlahValid: r.jumlahValid,
      punyaSnapshot: hasSnapshotPayload(r.daftarBerkasSnapshot),
      daftarBerkasSnapshot: [],
    })),
    config: local.config,
    source: local.source,
  };
}

/**
 * Mengambil & mendekompresi hanya 1 snapshot berdasarkan ID (khusus saat pulihkan versi).
 */
export async function getSnapshotById(id: string): Promise<RiwayatUnggahanItem | null> {
  const db = getDb();
  if (db) {
    try {
      const rows = await db
        .select()
        .from(riwayatSnapshots)
        .where(eq(riwayatSnapshots.id, id))
        .limit(1);
      if (rows.length === 0) return null;
      const s = rows[0];
      const decoded = decodeSnapshotPayload(s.daftarBerkasSnapshot);
      return {
        id: s.id,
        waktu: s.waktu,
        namaFile: s.namaFile,
        pengunggah: s.pengunggah,
        jumlahValid: s.jumlahValid,
        punyaSnapshot: decoded.length > 0,
        daftarBerkasSnapshot: decoded,
      };
    } catch (err) {
      logError('db.get_snapshot_by_id_failed', err, { id });
      throw new DatabaseUnavailableError('Gagal membaca snapshot dari database.', err);
    }
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError('DATABASE_URL belum dikonfigurasi di environment production.');
  }

  const local = await loadServerState({ includeSnapshots: true });
  return local.riwayatUnggahan.find((r) => r.id === id) ?? null;
}

/**
 * Menyimpan 1 baris berkas (INSERT/UPDATE) dengan dukungan optimistic concurrency (`expectedVersion`)
 * dan pembaruan `data_revision` atomik tanpa menyentuh baris lain.
 */
export async function upsertSingleBerkas(
  record: BerkasRecord,
  options?: {
    updateConfig?: SimonConfig;
    updatedBy?: string;
    expectedVersion?: number;
  }
): Promise<{ storage: 'postgresql' | 'local-file'; conflict?: boolean; version: number }> {
  invalidateServerStateCache();
  const db = getDb();
  if (db) {
    try {
      const rowVal = toDbBerkasRow(record, options?.updatedBy ?? null);

      if (options?.expectedVersion !== undefined) {
        const updatedRows = await db
          .update(berkas)
          .set({
            ...rowVal,
            version: sql`${berkas.version} + 1`,
            updatedAt: new Date(),
          })
          .where(and(eq(berkas.id, record.id), eq(berkas.version, options.expectedVersion)))
          .returning({ version: berkas.version });

        if (updatedRows.length === 0) {
          return { storage: 'postgresql', conflict: true, version: options.expectedVersion };
        }

        if (options.updateConfig) {
          await db
            .insert(pengaturanAplikasi)
            .values({
              key: 'simon_config',
              value: serializeConfigForStorage(options.updateConfig),
            })
            .onConflictDoUpdate({
              target: pengaturanAplikasi.key,
              set: {
                value: serializeConfigForStorage(options.updateConfig),
                updatedAt: new Date(),
              },
            });
        }
        await bumpDbRevision(db);
        return { storage: 'postgresql', version: updatedRows[0].version };
      }

      const returned = await db
        .insert(berkas)
        .values({ ...rowVal, version: 1 })
        .onConflictDoUpdate({
          target: berkas.id,
          set: {
            rowExcel: rowVal.rowExcel,
            noBerkas: rowVal.noBerkas,
            tahun: rowVal.tahun,
            berkas: rowVal.berkas,
            noBerkasUkur: rowVal.noBerkasUkur,
            nonUkur: rowVal.nonUkur,
            nama: rowVal.nama,
            desa: rowVal.desa,
            kecamatanAsli: rowVal.kecamatanAsli,
            kecamatan: rowVal.kecamatan,
            permohonan: rowVal.permohonan,
            namaPU: rowVal.namaPU,
            tglSPKISO: rowVal.tglSPKISO,
            tglSetorPUISO: rowVal.tglSetorPUISO,
            namaPG: rowVal.namaPG,
            korsubTematikISO: rowVal.korsubTematikISO,
            korsubSurveiISO: rowVal.korsubSurveiISO,
            kasiISO: rowVal.kasiISO,
            posisiAsli: rowVal.posisiAsli,
            statusStandar: rowVal.statusStandar,
            petugas: rowVal.petugas,
            tanggalPosisiISO: rowVal.tanggalPosisiISO,
            tanggalPosisiTeks: rowVal.tanggalPosisiTeks,
            keterangan: rowVal.keterangan,
            alihmediaSU: rowVal.alihmediaSU,
            tahunJanggal: rowVal.tahunJanggal,
            catatanTahunJanggal: rowVal.catatanTahunJanggal,
            tanggalJanggal: rowVal.tanggalJanggal,
            catatanTanggalJanggal: rowVal.catatanTanggalJanggal,
            berkasGanda: rowVal.berkasGanda,
            catatanGanda: rowVal.catatanGanda,
            kemunculanGanda: rowVal.kemunculanGanda,
            tidakDiUnggahanTerakhir: rowVal.tidakDiUnggahanTerakhir,
            tahapan: rowVal.tahapan,
            ...(rowVal.updatedBy !== undefined ? { updatedBy: rowVal.updatedBy } : {}),
            version: sql`${berkas.version} + 1`,
            updatedAt: new Date(),
          },
        })
        .returning({ version: berkas.version });

      if (options?.updateConfig) {
        await db
          .insert(pengaturanAplikasi)
          .values({
            key: 'simon_config',
            value: serializeConfigForStorage(options.updateConfig),
          })
          .onConflictDoUpdate({
            target: pengaturanAplikasi.key,
            set: {
              value: serializeConfigForStorage(options.updateConfig),
              updatedAt: new Date(),
            },
          });
      }
      await bumpDbRevision(db);
      return { storage: 'postgresql', version: returned[0]?.version ?? 1 };
    } catch (err) {
      logError('db.upsert_single_berkas_failed', err, { id: record.id });
      throw new DatabaseUnavailableError('Gagal menyimpan perubahan berkas ke PostgreSQL.', err);
    }
  }

  const local = await readLocalStateFile();
  const idx = local.daftarBerkas.findIndex((b) => b.id === record.id);
  const nextVersion = idx !== -1 ? (local.daftarBerkas[idx].version ?? 1) + 1 : 1;
  if (
    idx !== -1 &&
    options?.expectedVersion !== undefined &&
    (local.daftarBerkas[idx].version ?? 1) !== options.expectedVersion
  ) {
    return { storage: 'local-file', conflict: true, version: local.daftarBerkas[idx].version ?? 1 };
  }
  const withVersion = { ...record, version: nextVersion };
  const nextList =
    idx !== -1
      ? local.daftarBerkas.map((b, i) => (i === idx ? withVersion : b))
      : [withVersion, ...local.daftarBerkas];
  await writeLocalStateFile({
    config: options?.updateConfig ?? local.config,
    daftarBerkas: nextList,
    riwayatUnggahan: local.riwayatUnggahan,
  });
  return { storage: 'local-file', version: nextVersion };
}

async function pruneExcessSnapshots(
  dbOrTx: SimonDb | SimonTxDb,
  maxSnapshots = MAX_SNAPSHOTS
): Promise<void> {
  const existing = await dbOrTx
    .select({ id: riwayatSnapshots.id })
    .from(riwayatSnapshots);
  const sorted = sortRiwayatUnggahan(existing);
  const prunedIds = sorted.slice(maxSnapshots).map((r) => r.id);
  if (prunedIds.length > 0) {
    await dbOrTx.delete(riwayatSnapshots).where(inArray(riwayatSnapshots.id, prunedIds));
  }
}

/**
 * Menyisipkan 1 snapshot terkompresi gzip (~150 KB) + memangkas snapshot lama tanpa menyentuh tabel `berkas`.
 */
export async function insertSnapshotOnly(
  snapshot: RiwayatUnggahanItem,
  options?: { maxSnapshots?: number; updateConfig?: SimonConfig }
): Promise<'postgresql' | 'local-file'> {
  invalidateServerStateCache();
  const maxSnap = options?.maxSnapshots ?? MAX_SNAPSHOTS;
  const db = getDb();
  if (db) {
    try {
      const encodedPayload = encodeSnapshotPayload(snapshot.daftarBerkasSnapshot || []);
      await db
        .insert(riwayatSnapshots)
        .values({
          id: snapshot.id,
          waktu: snapshot.waktu,
          namaFile: snapshot.namaFile,
          pengunggah: snapshot.pengunggah,
          jumlahValid: snapshot.jumlahValid,
          daftarBerkasSnapshot: encodedPayload,
        })
        .onConflictDoNothing();

      await pruneExcessSnapshots(db, maxSnap);

      if (options?.updateConfig) {
        await db
          .insert(pengaturanAplikasi)
          .values({
            key: 'simon_config',
            value: serializeConfigForStorage(options.updateConfig),
          })
          .onConflictDoUpdate({
            target: pengaturanAplikasi.key,
            set: {
              value: serializeConfigForStorage(options.updateConfig),
              updatedAt: new Date(),
            },
          });
      }
      await bumpDbRevision(db);
      return 'postgresql';
    } catch (err) {
      logError('db.insert_snapshot_only_failed', err, { snapshotId: snapshot.id });
      throw new DatabaseUnavailableError('Gagal menyimpan cadangan snapshot ke PostgreSQL.', err);
    }
  }

  const local = await readLocalStateFile();
  const nextRiwayat = [snapshot, ...local.riwayatUnggahan].slice(0, maxSnap);
  await writeLocalStateFile({
    config: options?.updateConfig ?? local.config,
    daftarBerkas: local.daftarBerkas,
    riwayatUnggahan: nextRiwayat,
  });
  return 'local-file';
}

/**
 * Menghapus 1 berkas dan (opsional) menyisipkan 1 snapshot cadangan terkompresi gzip tanpa menulis ulang tabel `berkas`.
 */
export async function deleteSingleBerkas(
  berkasId: string,
  options?: { newSnapshot?: RiwayatUnggahanItem; maxSnapshots?: number }
): Promise<'postgresql' | 'local-file'> {
  invalidateServerStateCache();
  const maxSnap = options?.maxSnapshots ?? MAX_SNAPSHOTS;
  const db = getDb();
  if (db) {
    try {
      await db.delete(berkas).where(eq(berkas.id, berkasId));

      if (options?.newSnapshot) {
        const s = options.newSnapshot;
        await db
          .insert(riwayatSnapshots)
          .values({
            id: s.id,
            waktu: s.waktu,
            namaFile: s.namaFile,
            pengunggah: s.pengunggah,
            jumlahValid: s.jumlahValid,
            daftarBerkasSnapshot: encodeSnapshotPayload(s.daftarBerkasSnapshot || []),
          })
          .onConflictDoNothing();
        await pruneExcessSnapshots(db, maxSnap);
      }

      await bumpDbRevision(db);
      return 'postgresql';
    } catch (err) {
      logError('db.delete_single_berkas_failed', err, { berkasId });
      throw new DatabaseUnavailableError('Gagal menghapus berkas dari PostgreSQL.', err);
    }
  }

  const local = await readLocalStateFile();
  const nextList = local.daftarBerkas.filter((b) => b.id !== berkasId);
  const nextRiwayat = options?.newSnapshot
    ? [options.newSnapshot, ...local.riwayatUnggahan].slice(0, maxSnap)
    : local.riwayatUnggahan;
  await writeLocalStateFile({
    config: local.config,
    daftarBerkas: nextList,
    riwayatUnggahan: nextRiwayat,
  });
  return 'local-file';
}

/**
 * Menambahkan batch berkas SPK baru ke DB secara atomik beserta audit trail `/admin/perubahan`
 * (bisa di-Undo per berkas dalam 7 hari), pembaruan config/sync_state, dan bump data_revision.
 */
export async function insertSpkBatchBerkas(
  records: BerkasRecord[],
  options: {
    actor: string;
    updateConfig?: SimonConfig;
    syncRuntimePatch?: SyncRuntimeMetaPatch;
    auditKeterangan?: string;
  }
): Promise<'postgresql' | 'local-file'> {
  invalidateServerStateCache();
  if (records.length === 0) {
    if (options.updateConfig) {
      await saveConfigOnly(options.updateConfig);
    }
    if (options.syncRuntimePatch) {
      await updateSyncRuntimeMeta(options.syncRuntimePatch, options.updateConfig);
    }
    return getDb() ? 'postgresql' : 'local-file';
  }

  const now = new Date();
  const tanggalWib = tanggalHariIniWibISO(now);
  const auditKet = (options.auditKeterangan || 'Input SPK dari Data Ukur').slice(0, 500);
  const actor = options.actor.slice(0, 120);

  const db = getDb();
  if (db) {
    try {
      await withDbTransaction(async (tx) => {
        const chunkSize = 100;
        for (let i = 0; i < records.length; i += chunkSize) {
          const chunk = records.slice(i, i + chunkSize);
          await tx
            .insert(berkas)
            .values(chunk.map((rec) => ({ ...toDbBerkasRow(rec, actor), version: 1 })));

          await tx.insert(berkasRiwayat).values(
            chunk.map((rec) => ({
              berkasId: rec.id.slice(0, 120),
              diubahOleh: actor,
              peran: 'ADMIN',
              posisiLama: null,
              posisiBaru: rec.posisiAsli ? rec.posisiAsli.slice(0, 120) : null,
              statusLama: null,
              statusBaru: rec.statusStandar ? String(rec.statusStandar).slice(0, 64) : null,
              keterangan: auditKet,
              tanggalWib,
              aksi: 'TAMBAH',
              sumber: SUMBER_AUDIT_KELOLA,
              berkasLabel: formatBerkasLabel(rec).slice(0, 120),
              namaPemohon: String(rec.nama || '').slice(0, 200),
              wilayah: formatWilayahRingkas(rec.desa, rec.kecamatanAsli || rec.kecamatan).slice(
                0,
                200
              ),
              detailPerubahan: {
                fields: [],
                ringkasan: buatRingkasanBerkasAudit(rec),
                snapshotSebelum: null,
                snapshotSesudah: buatSnapshotAuditBerkas(rec),
              },
              waktu: now,
            }))
          );
        }

        if (options.updateConfig) {
          await tx
            .insert(pengaturanAplikasi)
            .values({
              key: 'simon_config',
              value: serializeConfigForStorage(options.updateConfig),
            })
            .onConflictDoUpdate({
              target: pengaturanAplikasi.key,
              set: {
                value: serializeConfigForStorage(options.updateConfig),
                updatedAt: now,
              },
            });
        }

        if (options.syncRuntimePatch) {
          await upsertSyncRuntimeRow(tx, options.syncRuntimePatch);
        }

        await bumpDbRevision(tx);
      });
      return 'postgresql';
    } catch (err) {
      logError('db.insert_spk_batch_failed', err, { count: records.length });
      throw new DatabaseUnavailableError(
        'Gagal menyimpan batch berkas SPK ke PostgreSQL secara atomik.',
        err
      );
    }
  }

  const local = await readLocalStateFile();
  const withVersions = records.map((r) => ({ ...r, version: 1 }));
  await writeLocalStateFile({
    config: options.updateConfig ?? local.config,
    daftarBerkas: [...withVersions, ...local.daftarBerkas],
    riwayatUnggahan: local.riwayatUnggahan,
  });

  const existingAudit = await readLocalAuditEntries();
  let nextAuditId = existingAudit.reduce((max, item) => Math.max(max, item.id || 0), 0) + 1;
  const addedAudits: LocalAuditEntry[] = withVersions.map((rec) => ({
    id: nextAuditId++,
    berkasId: rec.id,
    diubahOleh: actor,
    peran: 'ADMIN',
    posisiLama: null,
    posisiBaru: rec.posisiAsli || null,
    statusLama: null,
    statusBaru: String(rec.statusStandar || ''),
    keterangan: auditKet,
    tanggalWib,
    aksi: 'TAMBAH',
    sumber: SUMBER_AUDIT_KELOLA,
    berkasLabel: formatBerkasLabel(rec),
    namaPemohon: rec.nama,
    wilayah: formatWilayahRingkas(rec.desa, rec.kecamatanAsli || rec.kecamatan),
    detailPerubahan: {
      fields: [],
      ringkasan: buatRingkasanBerkasAudit(rec),
      snapshotSebelum: null,
      snapshotSesudah: buatSnapshotAuditBerkas(rec),
    },
    waktuISO: now.toISOString(),
  }));
  await writeLocalAuditEntries([...addedAudits.reverse(), ...existingAudit]);

  return 'local-file';
}

/**
 * Mengganti seluruh isi tabel `berkas` secara atomik dalam 1 transaksi Pool SQL (chunk 250 baris)
 * agar tidak menabrak batas payload HTTP 10 MB Neon dan otomatis ROLLBACK jika gagal.
 */
export async function replaceAllBerkasTransactional(params: {
  config: SimonConfig;
  daftarBerkas: BerkasRecord[];
  updatedBy?: string;
  newSnapshot?: RiwayatUnggahanItem;
  resetSnapshotsTo?: RiwayatUnggahanItem[];
  maxSnapshots?: number;
  syncRuntimePatch?: SyncRuntimeMetaPatch;
}): Promise<'postgresql' | 'local-file'> {
  invalidateServerStateCache();
  const maxSnap = params.maxSnapshots ?? MAX_SNAPSHOTS;
  const db = getDb();
  if (db) {
    try {
      await withDbTransaction(async (tx) => {
        await tx
          .insert(pengaturanAplikasi)
          .values({
            key: 'simon_config',
            value: serializeConfigForStorage(params.config),
          })
          .onConflictDoUpdate({
            target: pengaturanAplikasi.key,
            set: {
              value: serializeConfigForStorage(params.config),
              updatedAt: new Date(),
            },
          });

        await tx.delete(berkas);
        const chunkSize = 250;
        for (let i = 0; i < params.daftarBerkas.length; i += chunkSize) {
          const chunk = params.daftarBerkas
            .slice(i, i + chunkSize)
            .map((row) => toDbBerkasRow(row, params.updatedBy ?? null));
          if (chunk.length > 0) {
            await tx.insert(berkas).values(chunk);
          }
        }

        if (params.resetSnapshotsTo) {
          await tx.delete(riwayatSnapshots);
          for (const s of params.resetSnapshotsTo.slice(0, maxSnap)) {
            await tx.insert(riwayatSnapshots).values({
              id: s.id,
              waktu: s.waktu,
              namaFile: s.namaFile,
              pengunggah: s.pengunggah,
              jumlahValid: s.jumlahValid,
              daftarBerkasSnapshot: encodeSnapshotPayload(s.daftarBerkasSnapshot || []),
            });
          }
        } else if (params.newSnapshot) {
          const s = params.newSnapshot;
          await tx
            .insert(riwayatSnapshots)
            .values({
              id: s.id,
              waktu: s.waktu,
              namaFile: s.namaFile,
              pengunggah: s.pengunggah,
              jumlahValid: s.jumlahValid,
              daftarBerkasSnapshot: encodeSnapshotPayload(s.daftarBerkasSnapshot || []),
            })
            .onConflictDoNothing();
          await pruneExcessSnapshots(tx, maxSnap);
        }

        if (params.syncRuntimePatch) {
          await upsertSyncRuntimeRow(tx, params.syncRuntimePatch);
        }

        await bumpDbRevision(tx);
      });
      return 'postgresql';
    } catch (err) {
      logError('db.replace_all_berkas_failed', err, { count: params.daftarBerkas.length });
      throw new DatabaseUnavailableError(
        'Gagal menyimpan kumpulan data berkas ke PostgreSQL secara atomik.',
        err
      );
    }
  }

  const local = await readLocalStateFile();
  const nextRiwayat = params.resetSnapshotsTo
    ? params.resetSnapshotsTo.slice(0, maxSnap)
    : params.newSnapshot
    ? [params.newSnapshot, ...local.riwayatUnggahan].slice(0, maxSnap)
    : local.riwayatUnggahan;
  await writeLocalStateFile({
    config: params.config,
    daftarBerkas: params.daftarBerkas,
    riwayatUnggahan: nextRiwayat,
  });
  return 'local-file';
}

/**
 * Menyimpan hanya `pengaturan_aplikasi` (`simon_config`) tanpa menghapus/menulis ulang `berkas`.
 */
export async function saveConfigOnly(config: SimonConfig): Promise<'postgresql' | 'local-file'> {
  invalidateServerStateCache();
  const db = getDb();
  if (db) {
    try {
      await db
        .insert(pengaturanAplikasi)
        .values({
          key: 'simon_config',
          value: serializeConfigForStorage(config),
        })
        .onConflictDoUpdate({
          target: pengaturanAplikasi.key,
          set: {
            value: serializeConfigForStorage(config),
            updatedAt: new Date(),
          },
        });
      await bumpDbRevision(db);
      return 'postgresql';
    } catch (err) {
      logError('db.save_config_only_failed', err);
      throw new DatabaseUnavailableError('Gagal menyimpan konfigurasi ke PostgreSQL.', err);
    }
  }

  const local = await readLocalStateFile();
  return writeLocalStateFile({
    config,
    daftarBerkas: local.daftarBerkas,
    riwayatUnggahan: local.riwayatUnggahan,
  });
}

async function upsertSyncRuntimeRow(
  dbOrTx: SimonDb | SimonTxDb,
  patch: SyncRuntimeMetaPatch
): Promise<void> {
  const now = new Date();
  const updateSet: Partial<typeof syncState.$inferInsert> = { updatedAt: now };
  if (patch.lastSyncAt !== undefined) updateSet.lastSyncAt = patch.lastSyncAt;
  if (patch.lastPullText !== undefined) {
    updateSet.lastPullText = patch.lastPullText ? patch.lastPullText.slice(0, 80) : null;
  }
  if (patch.lastPushText !== undefined) {
    updateSet.lastPushText = patch.lastPushText ? patch.lastPushText.slice(0, 80) : null;
  }
  if (patch.lastStatusMessage !== undefined) {
    updateSet.lastStatusMessage = patch.lastStatusMessage
      ? patch.lastStatusMessage.slice(0, 240)
      : null;
  }
  if (patch.lastContentHash !== undefined) {
    updateSet.lastContentHash = patch.lastContentHash
      ? patch.lastContentHash.slice(0, 128)
      : null;
  }

  try {
    await dbOrTx
      .insert(syncState)
      .values({
        key: SYNC_KEY_SHEETS,
        revision: 1,
        lastSyncAt: patch.lastSyncAt ?? null,
        lastPullText: patch.lastPullText ? patch.lastPullText.slice(0, 80) : null,
        lastPushText: patch.lastPushText ? patch.lastPushText.slice(0, 80) : null,
        lastStatusMessage: patch.lastStatusMessage
          ? patch.lastStatusMessage.slice(0, 240)
          : null,
        lastContentHash: patch.lastContentHash ? patch.lastContentHash.slice(0, 128) : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: syncState.key,
        set: updateSet,
      });
  } catch (err) {
    if (isMissingRelationError(err)) {
      logWarn('db.sync_state_missing_on_meta', { hint: 'Jalankan pnpm run db:migrate' });
      return;
    }
    throw err;
  }
}

/**
 * Memperbarui metadata runtime sinkronisasi Google Sheets pada tabel `sync_state`
 * (menghilangkan write contention pada baris global `simon_config`).
 */
export async function updateSyncRuntimeMeta(
  patch: SyncRuntimeMetaPatch,
  localFallbackConfig?: SimonConfig
): Promise<void> {
  invalidateServerStateCache();
  const db = getDb();
  if (db) {
    try {
      await upsertSyncRuntimeRow(db, patch);
      await bumpDbRevision(db);
      return;
    } catch (err) {
      logWarn('db.update_sync_runtime_meta_failed', {
        message: err instanceof Error ? err.message : String(err),
      });
      return;
    }
  }

  if (localFallbackConfig) {
    await saveConfigOnly(localFallbackConfig);
  }
}

/**
 * Distributed lock untuk mencegah auto-sync Google Sheets berjalan ganda lintas serverless instance.
 */
export async function acquireSyncLock(owner: string, ttlMs = 180_000): Promise<boolean> {
  const db = getDb();
  if (!db) return true;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  try {
    await db
      .insert(syncState)
      .values({
        key: SYNC_KEY_SHEETS,
        revision: 1,
        lockOwner: null,
        lockExpiresAt: null,
        updatedAt: now,
      })
      .onConflictDoNothing();

    const claimed = await db
      .update(syncState)
      .set({
        lockOwner: owner.slice(0, 120),
        lockExpiresAt: expiresAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(syncState.key, SYNC_KEY_SHEETS),
          or(
            sql`${syncState.lockExpiresAt} IS NULL`,
            sql`${syncState.lockExpiresAt} < ${now}`,
            eq(syncState.lockOwner, owner.slice(0, 120))
          )
        )
      )
      .returning({ key: syncState.key });
    return claimed.length > 0;
  } catch (err) {
    if (isMissingRelationError(err)) return true;
    logWarn('db.acquire_sync_lock_failed', {
      message: err instanceof Error ? err.message : String(err),
    });
    return true;
  }
}

export async function releaseSyncLock(owner: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db
      .update(syncState)
      .set({ lockOwner: null, lockExpiresAt: null, updatedAt: new Date() })
      .where(and(eq(syncState.key, SYNC_KEY_SHEETS), eq(syncState.lockOwner, owner.slice(0, 120))));
  } catch (err) {
    if (!isMissingRelationError(err)) {
      logWarn('db.release_sync_lock_failed', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

interface LocalAuditEntry {
  id: number;
  berkasId: string;
  diubahOleh: string;
  peran: string;
  posisiLama: string | null;
  posisiBaru: string | null;
  statusLama: string | null;
  statusBaru: string | null;
  keterangan: string;
  tanggalWib: string;
  aksi: string;
  sumber: string;
  berkasLabel: string;
  namaPemohon: string;
  wilayah: string;
  detailPerubahan: Record<string, unknown>;
  waktuISO: string;
}

const AKSI_KELOLA_VALID: AksiPerubahanKelola[] = ['TAMBAH', 'UBAH', 'HAPUS'];

function normAksiKelola(raw: string | null | undefined): AksiPerubahanKelola {
  const up = String(raw || '').trim().toUpperCase();
  if (up === 'TAMBAH' || up === 'HAPUS' || up === 'UBAH') return up;
  return 'UBAH';
}

async function readLocalAuditEntries(): Promise<LocalAuditEntry[]> {
  try {
    const raw = await fs.readFile(AUDIT_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalAuditEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeLocalAuditEntries(entries: LocalAuditEntry[]): Promise<void> {
  if (isProductionRuntime() || process.cwd().startsWith('/var/task')) return;
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${AUDIT_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(entries.slice(0, 2000)), 'utf8');
  await fs.rename(tmpFile, AUDIT_FILE);
}

/**
 * Menghapus permanen catatan `berkas_riwayat` yang lebih tua dari `retensiHari` hari kalender WIB
 * (inklusif hari ini). Secara default di-throttle maksimal 1x per hari WIB per instance;
 * gunakan `{ force: true }` pada cron harian.
 */
export async function pruneExpiredBerkasAudit(
  retensiHari = RETENSI_RIWAYAT_HARI,
  options?: { force?: boolean }
): Promise<number> {
  const { hariIniISO, cutoffDateISO, cutoffUtc } = batasRetensiAuditWib(retensiHari);
  if (!options?.force && globalForCache.__simonAuditLastPruneWibDay === hariIniISO) {
    return 0;
  }

  try {
    const db = getDb();
    if (db) {
      const deleted = await db
        .delete(berkasRiwayat)
        .where(
          or(
            and(ne(berkasRiwayat.tanggalWib, ''), lt(berkasRiwayat.tanggalWib, cutoffDateISO)),
            and(eq(berkasRiwayat.tanggalWib, ''), lt(berkasRiwayat.waktu, cutoffUtc))
          )
        )
        .returning({ id: berkasRiwayat.id });
      globalForCache.__simonAuditLastPruneWibDay = hariIniISO;
      return deleted.length;
    }

    if (isProductionRuntime()) return 0;

    const local = await readLocalAuditEntries();
    const kept = local.filter((e) => e.tanggalWib >= cutoffDateISO);
    const removed = local.length - kept.length;
    if (removed > 0) {
      await writeLocalAuditEntries(kept);
    }
    globalForCache.__simonAuditLastPruneWibDay = hariIniISO;
    return removed;
  } catch (err) {
    logWarn('audit.prune_failed', {
      cutoffDateISO,
      message: err instanceof Error ? err.message : String(err),
    });
    return 0;
  }
}

export async function logBerkasAudit(entry: {
  berkasId: string;
  diubahOleh: string;
  peran: string;
  posisiLama?: string | null;
  posisiBaru?: string | null;
  statusLama?: string | null;
  statusBaru?: string | null;
  keterangan?: string;
  aksi?: AksiPerubahanKelola | string;
  sumber?: string;
  berkasLabel?: string;
  namaPemohon?: string;
  wilayah?: string;
  detailPerubahan?: DetailPerubahanKelola | Record<string, unknown>;
}): Promise<number | null> {
  const now = new Date();
  const tanggalWib = tanggalHariIniWibISO(now);
  const aksi = String(entry.aksi || 'UBAH').slice(0, 32);
  const sumber = String(entry.sumber || 'SISTEM').slice(0, 32);
  const berkasLabel = String(entry.berkasLabel || '').slice(0, 120);
  const namaPemohon = String(entry.namaPemohon || '').slice(0, 200);
  const wilayah = String(entry.wilayah || '').slice(0, 200);
  const detailPerubahan =
    entry.detailPerubahan && typeof entry.detailPerubahan === 'object'
      ? (entry.detailPerubahan as Record<string, unknown>)
      : {};

  try {
    const db = getDb();
    if (db) {
      const inserted = await db
        .insert(berkasRiwayat)
        .values({
          berkasId: entry.berkasId.slice(0, 120),
          diubahOleh: entry.diubahOleh.slice(0, 120),
          peran: entry.peran.slice(0, 24),
          posisiLama: entry.posisiLama ? entry.posisiLama.slice(0, 160) : null,
          posisiBaru: entry.posisiBaru ? entry.posisiBaru.slice(0, 160) : null,
          statusLama: entry.statusLama ? entry.statusLama.slice(0, 64) : null,
          statusBaru: entry.statusBaru ? entry.statusBaru.slice(0, 64) : null,
          keterangan: entry.keterangan || '',
          tanggalWib,
          aksi,
          sumber,
          berkasLabel,
          namaPemohon,
          wilayah,
          detailPerubahan,
          waktu: now,
        })
        .returning({ id: berkasRiwayat.id });
      void pruneExpiredBerkasAudit(RETENSI_RIWAYAT_HARI);
      return inserted[0]?.id ?? null;
    }

    if (isProductionRuntime()) return null;

    const { cutoffDateISO } = batasRetensiAuditWib(RETENSI_RIWAYAT_HARI, now);
    const prev = await readLocalAuditEntries();
    const nextId = prev.length > 0 ? Math.max(...prev.map((x) => x.id)) + 1 : 1;
    const item: LocalAuditEntry = {
      id: nextId,
      berkasId: entry.berkasId.slice(0, 120),
      diubahOleh: entry.diubahOleh.slice(0, 120),
      peran: entry.peran.slice(0, 24),
      posisiLama: entry.posisiLama ? entry.posisiLama.slice(0, 160) : null,
      posisiBaru: entry.posisiBaru ? entry.posisiBaru.slice(0, 160) : null,
      statusLama: entry.statusLama ? entry.statusLama.slice(0, 64) : null,
      statusBaru: entry.statusBaru ? entry.statusBaru.slice(0, 64) : null,
      keterangan: entry.keterangan || '',
      tanggalWib,
      aksi,
      sumber,
      berkasLabel,
      namaPemohon,
      wilayah,
      detailPerubahan,
      waktuISO: now.toISOString(),
    };
    const pruned = [item, ...prev].filter((e) => e.tanggalWib >= cutoffDateISO);
    await writeLocalAuditEntries(pruned);
    return nextId;
  } catch (err) {
    logWarn('audit.insert_failed', {
      berkasId: entry.berkasId,
      actor: entry.diubahOleh,
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export async function getAuditEntryById(auditId: number): Promise<RiwayatPerubahanItem | null> {
  const db = getDb();
  if (db) {
    const rows = await db
      .select()
      .from(berkasRiwayat)
      .where(and(eq(berkasRiwayat.id, auditId), eq(berkasRiwayat.sumber, SUMBER_AUDIT_KELOLA)))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const aksi = normAksiKelola(row.aksi);
    const waktuDate = row.waktu instanceof Date ? row.waktu : new Date(row.waktu);
    const tanggalWib = row.tanggalWib || tanggalHariIniWibISO(waktuDate);
    const detailPerubahan = normalisasiDetailPerubahan({
      rawDetail: row.detailPerubahan,
      aksi,
      posisiLama: row.posisiLama,
      posisiBaru: row.posisiBaru,
      statusLama: row.statusLama,
      statusBaru: row.statusBaru,
      keterangan: row.keterangan,
    });
    return {
      id: row.id,
      berkasId: row.berkasId,
      berkasLabel: row.berkasLabel || row.berkasId,
      namaPemohon: row.namaPemohon || '',
      wilayah: row.wilayah || '',
      aksi,
      diubahOleh: row.diubahOleh,
      posisiLama: row.posisiLama ?? null,
      posisiBaru: row.posisiBaru ?? null,
      statusLama: row.statusLama ?? null,
      statusBaru: row.statusBaru ?? null,
      keterangan: row.keterangan || '',
      tanggalWib,
      waktuISO: waktuDate.toISOString(),
      jamWib: formatJamWib(waktuDate),
      bisaUndo: dapatDiUndo({ aksi, detailPerubahan }),
      jumlahPerubahanHariIni: 1,
      detailPerubahan,
    };
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError(
      'DATABASE_URL belum dikonfigurasi di environment production.'
    );
  }

  const local = await readLocalAuditEntries();
  const found = local.find((e) => e.id === auditId && e.sumber === SUMBER_AUDIT_KELOLA);
  if (!found) return null;
  const aksi = normAksiKelola(found.aksi);
  const detailPerubahan = normalisasiDetailPerubahan({
    rawDetail: found.detailPerubahan,
    aksi,
    posisiLama: found.posisiLama,
    posisiBaru: found.posisiBaru,
    statusLama: found.statusLama,
    statusBaru: found.statusBaru,
    keterangan: found.keterangan,
  });
  return {
    id: found.id,
    berkasId: found.berkasId,
    berkasLabel: found.berkasLabel || found.berkasId,
    namaPemohon: found.namaPemohon || '',
    wilayah: found.wilayah || '',
    aksi,
    diubahOleh: found.diubahOleh,
    posisiLama: found.posisiLama,
    posisiBaru: found.posisiBaru,
    statusLama: found.statusLama,
    statusBaru: found.statusBaru,
    keterangan: found.keterangan,
    tanggalWib: found.tanggalWib,
    waktuISO: found.waktuISO,
    jamWib: formatJamWib(found.waktuISO),
    bisaUndo: dapatDiUndo({ aksi, detailPerubahan }),
    jumlahPerubahanHariIni: 1,
    detailPerubahan,
  };
}

export async function markAuditEntryUndone(
  auditId: number,
  meta: { undoneAtISO: string; undoneBy: string; undoAuditId?: number | null }
): Promise<void> {
  const db = getDb();
  if (db) {
    const rows = await db
      .select({ detailPerubahan: berkasRiwayat.detailPerubahan })
      .from(berkasRiwayat)
      .where(eq(berkasRiwayat.id, auditId))
      .limit(1);
    const prevObj =
      rows[0]?.detailPerubahan && typeof rows[0].detailPerubahan === 'object'
        ? (rows[0].detailPerubahan as Record<string, unknown>)
        : {};
    await db
      .update(berkasRiwayat)
      .set({
        detailPerubahan: {
          ...prevObj,
          undoneAtISO: meta.undoneAtISO,
          undoneBy: meta.undoneBy,
          ...(typeof meta.undoAuditId === 'number' ? { undoAuditId: meta.undoAuditId } : {}),
        },
      })
      .where(eq(berkasRiwayat.id, auditId));
    return;
  }

  if (isProductionRuntime()) return;

  const local = await readLocalAuditEntries();
  const next = local.map((item) =>
    item.id === auditId
      ? {
          ...item,
          detailPerubahan: {
            ...(item.detailPerubahan || {}),
            undoneAtISO: meta.undoneAtISO,
            undoneBy: meta.undoneBy,
            ...(typeof meta.undoAuditId === 'number' ? { undoAuditId: meta.undoAuditId } : {}),
          },
        }
      : item
  );
  await writeLocalAuditEntries(next);
}

export interface QueryPerubahanKelolaParams {
  dari?: string;
  sampai?: string;
  aksi?: 'ALL' | AksiPerubahanKelola;
  q?: string;
  page?: number;
  limit?: number;
}

export interface QueryPerubahanKelolaResult {
  items: RiwayatPerubahanItem[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  retensiHari: number;
  hariIniWib: string;
  batasMulaiWib: string;
  dari: string;
  sampai: string;
  ringkasan: RingkasanPerubahanPeriode;
  ringkasanPerHari: RingkasanPerubahanHari[];
  jumlahPerBerkasHari: Record<string, number>;
}

function susunRingkasanDariCounts(
  rows: { tanggalWib: string; aksi: string; count: number }[],
  perBerkasRows: { tanggalWib: string; berkasId: string; count: number }[]
): {
  ringkasan: RingkasanPerubahanPeriode;
  ringkasanPerHari: RingkasanPerubahanHari[];
  jumlahPerBerkasHari: Record<string, number>;
} {
  const byDay = new Map<string, RingkasanPerubahanHari>();
  const unikPerDay = new Map<string, Set<string>>();
  const unikTotal = new Set<string>();
  const jumlahPerBerkasHari: Record<string, number> = {};

  for (const pb of perBerkasRows) {
    const tgl = pb.tanggalWib || '-';
    const bid = pb.berkasId || '';
    const cnt = Number(pb.count) || 0;
    if (!bid || cnt <= 0) continue;
    jumlahPerBerkasHari[`${tgl}::${bid}`] = cnt;
    unikTotal.add(bid);
    if (!unikPerDay.has(tgl)) unikPerDay.set(tgl, new Set());
    unikPerDay.get(tgl)!.add(bid);
  }

  const ringkasan: RingkasanPerubahanPeriode = {
    total: 0,
    berkasUnik: unikTotal.size,
    ditambah: 0,
    diubah: 0,
    dihapus: 0,
  };

  for (const r of rows) {
    const tgl = r.tanggalWib || '-';
    const cnt = Number(r.count) || 0;
    if (cnt <= 0) continue;
    const aksi = normAksiKelola(r.aksi);
    const cur = byDay.get(tgl) ?? {
      tanggalWib: tgl,
      total: 0,
      berkasUnik: unikPerDay.get(tgl)?.size ?? 0,
      ditambah: 0,
      diubah: 0,
      dihapus: 0,
    };
    cur.total += cnt;
    ringkasan.total += cnt;
    if (aksi === 'TAMBAH') {
      cur.ditambah += cnt;
      ringkasan.ditambah += cnt;
    } else if (aksi === 'HAPUS') {
      cur.dihapus += cnt;
      ringkasan.dihapus += cnt;
    } else {
      cur.diubah += cnt;
      ringkasan.diubah += cnt;
    }
    byDay.set(tgl, cur);
  }

  const ringkasanPerHari = Array.from(byDay.values()).sort((a, b) =>
    b.tanggalWib.localeCompare(a.tanggalWib)
  );
  return { ringkasan, ringkasanPerHari, jumlahPerBerkasHari };
}

/**
 * Mengambil riwayat perubahan khusus CRUD Kelola Berkas dalam jendela retensi 7 hari WIB.
 */
export async function queryRiwayatPerubahanKelola(
  params: QueryPerubahanKelolaParams = {}
): Promise<QueryPerubahanKelolaResult> {
  await pruneExpiredBerkasAudit(RETENSI_RIWAYAT_HARI);

  const { hariIniISO, cutoffDateISO } = batasRetensiAuditWib(RETENSI_RIWAYAT_HARI);
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const limit = Math.max(10, Math.min(200, Math.floor(params.limit ?? 50)));
  const offset = (page - 1) * limit;
  const aksiFilter = params.aksi && params.aksi !== 'ALL' ? params.aksi : null;
  const qClean = String(params.q || '').trim();

  let dari = params.dari && params.dari >= cutoffDateISO ? params.dari : cutoffDateISO;
  let sampai = params.sampai && params.sampai <= hariIniISO ? params.sampai : hariIniISO;
  if (dari > hariIniISO) dari = hariIniISO;
  if (sampai < cutoffDateISO) sampai = cutoffDateISO;
  if (dari > sampai) {
    const tmp = dari;
    dari = sampai;
    sampai = tmp;
  }

  const db = getDb();
  if (db) {
    try {
      const baseConditions = [
        eq(berkasRiwayat.sumber, SUMBER_AUDIT_KELOLA),
        inArray(berkasRiwayat.aksi, AKSI_KELOLA_VALID),
        gte(berkasRiwayat.tanggalWib, dari),
        lte(berkasRiwayat.tanggalWib, sampai),
      ];

      if (qClean) {
        const pattern = `%${qClean}%`;
        const searchOr = or(
          ilike(berkasRiwayat.berkasLabel, pattern),
          ilike(berkasRiwayat.namaPemohon, pattern),
          ilike(berkasRiwayat.wilayah, pattern),
          ilike(berkasRiwayat.diubahOleh, pattern),
          ilike(berkasRiwayat.keterangan, pattern),
          ilike(berkasRiwayat.berkasId, pattern),
          ilike(berkasRiwayat.posisiLama, pattern),
          ilike(berkasRiwayat.posisiBaru, pattern)
        );
        if (searchOr) baseConditions.push(searchOr);
      }

      const listConditions = aksiFilter
        ? [...baseConditions, eq(berkasRiwayat.aksi, aksiFilter)]
        : baseConditions;

      const [rows, groupedRows, perBerkasRows] = await Promise.all([
        db
          .select()
          .from(berkasRiwayat)
          .where(and(...listConditions))
          .orderBy(desc(berkasRiwayat.waktu), desc(berkasRiwayat.id))
          .limit(limit)
          .offset(offset),
        db
          .select({
            tanggalWib: berkasRiwayat.tanggalWib,
            aksi: berkasRiwayat.aksi,
            count: sql<number>`count(*)::int`,
          })
          .from(berkasRiwayat)
          .where(and(...baseConditions))
          .groupBy(berkasRiwayat.tanggalWib, berkasRiwayat.aksi),
        db
          .select({
            tanggalWib: berkasRiwayat.tanggalWib,
            berkasId: berkasRiwayat.berkasId,
            count: sql<number>`count(*)::int`,
          })
          .from(berkasRiwayat)
          .where(and(...baseConditions))
          .groupBy(berkasRiwayat.tanggalWib, berkasRiwayat.berkasId),
      ]);

      const { ringkasan, ringkasanPerHari, jumlahPerBerkasHari } = susunRingkasanDariCounts(
        groupedRows,
        perBerkasRows
      );
      const total = aksiFilter
        ? aksiFilter === 'TAMBAH'
          ? ringkasan.ditambah
          : aksiFilter === 'HAPUS'
          ? ringkasan.dihapus
          : ringkasan.diubah
        : ringkasan.total;

      const items: RiwayatPerubahanItem[] = rows.map((row) => {
        const aksi = normAksiKelola(row.aksi);
        const waktuDate = row.waktu instanceof Date ? row.waktu : new Date(row.waktu);
        const tanggalWib = row.tanggalWib || tanggalHariIniWibISO(waktuDate);
        const detailPerubahan = normalisasiDetailPerubahan({
          rawDetail: row.detailPerubahan,
          aksi,
          posisiLama: row.posisiLama,
          posisiBaru: row.posisiBaru,
          statusLama: row.statusLama,
          statusBaru: row.statusBaru,
          keterangan: row.keterangan,
        });
        return {
          id: row.id,
          berkasId: row.berkasId,
          berkasLabel: row.berkasLabel || row.berkasId,
          namaPemohon: row.namaPemohon || '',
          wilayah: row.wilayah || '',
          aksi,
          diubahOleh: row.diubahOleh,
          posisiLama: row.posisiLama ?? null,
          posisiBaru: row.posisiBaru ?? null,
          statusLama: row.statusLama ?? null,
          statusBaru: row.statusBaru ?? null,
          keterangan: row.keterangan || '',
          tanggalWib,
          waktuISO: waktuDate.toISOString(),
          jamWib: formatJamWib(waktuDate),
          bisaUndo: dapatDiUndo({ aksi, detailPerubahan }),
          jumlahPerubahanHariIni: jumlahPerBerkasHari[`${tanggalWib}::${row.berkasId}`] ?? 1,
          detailPerubahan,
        };
      });

      return {
        items,
        total,
        page,
        limit,
        hasMore: offset + items.length < total,
        retensiHari: RETENSI_RIWAYAT_HARI,
        hariIniWib: hariIniISO,
        batasMulaiWib: cutoffDateISO,
        dari,
        sampai,
        ringkasan,
        ringkasanPerHari,
        jumlahPerBerkasHari,
      };
    } catch (err) {
      logError('db.query_perubahan_kelola_failed', err);
      throw new DatabaseUnavailableError(
        'Gagal memuat History Perubahan dari PostgreSQL.',
        err
      );
    }
  }

  if (isProductionRuntime()) {
    throw new DatabaseUnavailableError(
      'DATABASE_URL belum dikonfigurasi di environment production.'
    );
  }

  // Fallback dev lokal tanpa DATABASE_URL
  const local = await readLocalAuditEntries();
  const qLow = qClean.toLowerCase();
  const baseMatched = local.filter((e) => {
    if (e.sumber !== SUMBER_AUDIT_KELOLA) return false;
    if (!AKSI_KELOLA_VALID.includes(normAksiKelola(e.aksi))) return false;
    if (e.tanggalWib < dari || e.tanggalWib > sampai) return false;
    if (qLow) {
      const hay = [
        e.berkasLabel,
        e.namaPemohon,
        e.wilayah,
        e.diubahOleh,
        e.keterangan,
        e.berkasId,
        e.posisiLama || '',
        e.posisiBaru || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(qLow)) return false;
    }
    return true;
  });

  const groupedMap = new Map<string, { tanggalWib: string; aksi: string; count: number }>();
  const perBerkasMap = new Map<string, { tanggalWib: string; berkasId: string; count: number }>();
  for (const e of baseMatched) {
    const aksiNorm = normAksiKelola(e.aksi);
    const k = `${e.tanggalWib}::${aksiNorm}`;
    const cur = groupedMap.get(k) ?? {
      tanggalWib: e.tanggalWib,
      aksi: aksiNorm,
      count: 0,
    };
    cur.count += 1;
    groupedMap.set(k, cur);

    const bk = `${e.tanggalWib}::${e.berkasId}`;
    const bcur = perBerkasMap.get(bk) ?? {
      tanggalWib: e.tanggalWib,
      berkasId: e.berkasId,
      count: 0,
    };
    bcur.count += 1;
    perBerkasMap.set(bk, bcur);
  }
  const { ringkasan, ringkasanPerHari, jumlahPerBerkasHari } = susunRingkasanDariCounts(
    Array.from(groupedMap.values()),
    Array.from(perBerkasMap.values())
  );

  const listMatched = aksiFilter
    ? baseMatched.filter((e) => normAksiKelola(e.aksi) === aksiFilter)
    : baseMatched;
  const total = listMatched.length;
  const sliced = listMatched.slice(offset, offset + limit);

  const items: RiwayatPerubahanItem[] = sliced.map((e) => {
    const aksi = normAksiKelola(e.aksi);
    const detailPerubahan = normalisasiDetailPerubahan({
      rawDetail: e.detailPerubahan,
      aksi,
      posisiLama: e.posisiLama,
      posisiBaru: e.posisiBaru,
      statusLama: e.statusLama,
      statusBaru: e.statusBaru,
      keterangan: e.keterangan,
    });
    return {
      id: e.id,
      berkasId: e.berkasId,
      berkasLabel: e.berkasLabel || e.berkasId,
      namaPemohon: e.namaPemohon || '',
      wilayah: e.wilayah || '',
      aksi,
      diubahOleh: e.diubahOleh,
      posisiLama: e.posisiLama,
      posisiBaru: e.posisiBaru,
      statusLama: e.statusLama,
      statusBaru: e.statusBaru,
      keterangan: e.keterangan,
      tanggalWib: e.tanggalWib,
      waktuISO: e.waktuISO,
      jamWib: formatJamWib(e.waktuISO),
      bisaUndo: dapatDiUndo({ aksi, detailPerubahan }),
      jumlahPerubahanHariIni: jumlahPerBerkasHari[`${e.tanggalWib}::${e.berkasId}`] ?? 1,
      detailPerubahan,
    };
  });

  return {
    items,
    total,
    page,
    limit,
    hasMore: offset + items.length < total,
    retensiHari: RETENSI_RIWAYAT_HARI,
    hariIniWib: hariIniISO,
    batasMulaiWib: cutoffDateISO,
    dari,
    sampai,
    ringkasan,
    ringkasanPerHari,
    jumlahPerBerkasHari,
  };
}

export function maskBerkasForPublic(
  list: BerkasRecord[],
  bolehLihatKet: boolean
): BerkasRecord[] {
  if (bolehLihatKet) return list;
  return list.map((b) => ({
    ...b,
    keterangan: '',
  }));
}

export function getVersiAktifMeta(
  riwayat: RiwayatUnggahanItem[],
  versiId: string
): Omit<RiwayatUnggahanItem, 'daftarBerkasSnapshot'> | undefined {
  const found = riwayat.find((r) => r.id === versiId);
  if (!found) return undefined;
  return {
    id: found.id,
    waktu: found.waktu,
    namaFile: found.namaFile,
    pengunggah: found.pengunggah,
    jumlahValid: found.jumlahValid,
  };
}

export function buildShellMeta(state: PersistedAppState) {
  const gs = state.config.googleSheet;
  const stats = getCachedStats(state);
  const rawLaporan = state.config.laporanSyncTerakhir ?? null;
  const laporanSyncTerakhir = rawLaporan
    ? {
        ...rawLaporan,
        totalDuplikat:
          typeof rawLaporan.totalDuplikat === 'number' &&
          rawLaporan.totalDuplikat > rawLaporan.daftarDuplikat.length
            ? rawLaporan.totalDuplikat
            : rawLaporan.daftarDuplikat.length >= 200 &&
              stats.ganda > rawLaporan.daftarDuplikat.length
            ? stats.ganda
            : Math.max(rawLaporan.daftarDuplikat.length, Number(rawLaporan.totalDuplikat) || 0),
        totalAnomaliJanggal:
          typeof rawLaporan.totalAnomaliJanggal === 'number' &&
          rawLaporan.totalAnomaliJanggal > rawLaporan.daftarAnomaliJanggal.length
            ? rawLaporan.totalAnomaliJanggal
            : rawLaporan.daftarAnomaliJanggal.length >= 250 &&
              stats.janggal > rawLaporan.daftarAnomaliJanggal.length
            ? stats.janggal
            : Math.max(
                rawLaporan.daftarAnomaliJanggal.length,
                Number(rawLaporan.totalAnomaliJanggal) || 0
              ),
        totalNamaBaru: Math.max(
          rawLaporan.namaBaruList.length,
          Number(rawLaporan.totalNamaBaru) || 0
        ),
      }
    : null;

  return {
    jumlahBerkas: state.daftarBerkas.length,
    stats,
    versiAktifObj: getVersiAktifMeta(
      state.riwayatUnggahan,
      state.config.versiUnggahanAktif
    ),
    laporanSyncTerakhir,
    googleSheetAutoSync: gs
      ? {
          configured: Boolean(gs.url || (gs.appsScriptUrl && gs.bridgeToken)),
          enabled: Boolean(gs.autoSyncEnabled),
          intervalMinutes: gs.autoSyncIntervalMinutes ?? 15,
          lastAutoSyncAtISO: gs.lastAutoSyncAtISO ?? null,
          terakhirTarik: gs.terakhirTarik ?? null,
          statusSinkronTerakhir: gs.statusSinkronTerakhir ?? null,
        }
      : null,
  };
}
