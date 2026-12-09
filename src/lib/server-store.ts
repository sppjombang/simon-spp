import { promises as fs } from 'node:fs';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { getDbAsync } from '@/db';
import { berkas, berkasRiwayat, pengaturanAplikasi, riwayatSnapshots } from '@/db/schema';
import { evaluasiSemuaBerkas, hitungStatistikData } from '@/lib/berkas-engine';
import {
  buatDefaultConfig,
  buatDefaultState,
  migrasiConfigPemetaan,
  migrasiGoogleSheetConfig,
  migrasiIzinKeterangan,
  migrasiLaporanSync,
  migrasiTampilanKolomUser,
} from '@/lib/storage';
import type {
  BerkasRecord,
  PersistedAppState,
  RiwayatUnggahanItem,
  SimonConfig,
  StatistikData,
} from '@/types/simon';

const DATA_DIR = path.join(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'simon-spp-state.json');

const KV_KEY_CONFIG = 'simon:config';
const KV_KEY_BERKAS = 'simon:berkas';
const KV_KEY_RIWAYAT = 'simon:riwayat';

interface SimonKvNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

let cfKvChecked = false;
let cfKvCache: SimonKvNamespace | null = null;

async function getCloudflareKv(): Promise<SimonKvNamespace | null> {
  if (cfKvChecked) return cfKvCache;
  cfKvChecked = true;
  try {
    const modName = 'cloudflare:workers';
    const cfMod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ modName)) as {
      env?: { SIMON_STATE_KV?: SimonKvNamespace };
    };
    cfKvCache = cfMod.env?.SIMON_STATE_KV ?? null;
  } catch {
    cfKvCache = null;
  }
  return cfKvCache;
}

export interface LoadedServerState extends PersistedAppState {
  source: 'postgresql' | 'cloudflare-kv' | 'local-file' | 'default';
  snapshotsLoaded?: boolean;
}

// ponytail: cache in-memory per instance; diperbarui setiap saveServerState()
const globalForCache = globalThis as unknown as {
  __simonServerStateCache?: LoadedServerState;
};

const statsWeakCache = new WeakMap<BerkasRecord[], StatistikData>();
const ringkasWeakCache = new WeakMap<BerkasRecord[], BerkasRecord[]>();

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
    config.googleSheet = gs;
  }
  const laporanSync = migrasiLaporanSync(rawCfg.laporanSyncTerakhir);
  if (laporanSync) {
    config.laporanSyncTerakhir = laporanSync;
  }
  return config;
}

function sortRiwayatUnggahan(items: RiwayatUnggahanItem[]): RiwayatUnggahanItem[] {
  return items.sort((a, b) => {
    const ta = a.id.startsWith('v-') ? Number(a.id.slice(2)) || 0 : 0;
    const tb = b.id.startsWith('v-') ? Number(b.id.slice(2)) || 0 : 0;
    return tb - ta;
  });
}

export async function loadServerState(options?: {
  includeSnapshots?: boolean;
}): Promise<LoadedServerState> {
  const includeSnapshots = options?.includeSnapshots !== false;
  const existingCache = globalForCache.__simonServerStateCache;
  if (existingCache && (!includeSnapshots || existingCache.snapshotsLoaded !== false)) {
    if (!existingCache.config?.tampilanKolomUser) {
      existingCache.config = normalizeConfig(existingCache.config);
    }
    return existingCache;
  }

  try {
    const db = await getDbAsync();
    if (db) {
      if (existingCache && existingCache.source === 'postgresql' && includeSnapshots) {
        const snapRows = await db.select().from(riwayatSnapshots);
        const riwayatUnggahan = sortRiwayatUnggahan(
          snapRows.map((s) => ({
            id: s.id,
            waktu: s.waktu,
            namaFile: s.namaFile,
            pengunggah: s.pengunggah,
            jumlahValid: s.jumlahValid,
            daftarBerkasSnapshot: Array.isArray(s.daftarBerkasSnapshot)
              ? (s.daftarBerkasSnapshot as BerkasRecord[])
              : [],
          }))
        );
        const upgraded: LoadedServerState = {
          ...existingCache,
          config: normalizeConfig(existingCache.config),
          riwayatUnggahan,
          snapshotsLoaded: true,
        };
        globalForCache.__simonServerStateCache = upgraded;
        return upgraded;
      }

      const [cfgRows, berkasRows, snapRows] = await Promise.all([
        db.select().from(pengaturanAplikasi),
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
              })
              .from(riwayatSnapshots),
      ]);

      if (berkasRows.length > 0) {
        const cfgMap = new Map(cfgRows.map((r) => [r.key, r.value]));
        const config = normalizeConfig(cfgMap.get('simon_config') as Partial<SimonConfig> | undefined);
        const ctx = {
          tabelPemetaanStatus: config.tabelPemetaanStatus,
          tabelNamaPetugas: config.tabelNamaPetugas,
          petugasDikenal: new Set(config.petugasDikenal),
        };
        const rawBerkas: BerkasRecord[] = berkasRows.map((row) => ({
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
          tidakDiUnggahanTerakhir: row.tidakDiUnggahanTerakhir,
          tahapan: Array.isArray(row.tahapan) ? (row.tahapan as BerkasRecord['tahapan']) : [],
        }));
        const daftarBerkas = evaluasiSemuaBerkas(rawBerkas, ctx);
        const riwayatUnggahan: RiwayatUnggahanItem[] = sortRiwayatUnggahan(
          snapRows.map((s) => ({
            id: s.id,
            waktu: s.waktu,
            namaFile: s.namaFile,
            pengunggah: s.pengunggah,
            jumlahValid: s.jumlahValid,
            daftarBerkasSnapshot:
              'daftarBerkasSnapshot' in s && Array.isArray(s.daftarBerkasSnapshot)
                ? (s.daftarBerkasSnapshot as BerkasRecord[])
                : [],
          }))
        );
        const result: LoadedServerState = {
          config,
          daftarBerkas,
          riwayatUnggahan,
          source: 'postgresql',
          snapshotsLoaded: includeSnapshots,
        };
        globalForCache.__simonServerStateCache = result;
        return result;
      }
    }
  } catch {
    // fallback ke local file
  }

  const kv = await getCloudflareKv();
  if (kv) {
    try {
      const [cfgRaw, berkasRaw, riwayatRaw] = await Promise.all([
        kv.get(KV_KEY_CONFIG),
        kv.get(KV_KEY_BERKAS),
        kv.get(KV_KEY_RIWAYAT),
      ]);
      if (berkasRaw) {
        const parsedBerkas = JSON.parse(berkasRaw) as BerkasRecord[];
        if (Array.isArray(parsedBerkas) && parsedBerkas.length > 0) {
          const parsedCfg = cfgRaw ? (JSON.parse(cfgRaw) as Partial<SimonConfig>) : undefined;
          const config = normalizeConfig(parsedCfg);
          const ctx = {
            tabelPemetaanStatus: config.tabelPemetaanStatus,
            tabelNamaPetugas: config.tabelNamaPetugas,
            petugasDikenal: new Set(config.petugasDikenal),
          };
          const daftarBerkas = evaluasiSemuaBerkas(parsedBerkas, ctx);
          const riwayatUnggahan = riwayatRaw
            ? (JSON.parse(riwayatRaw) as RiwayatUnggahanItem[])
            : [];
          const result: LoadedServerState = {
            config,
            daftarBerkas,
            riwayatUnggahan,
            source: 'cloudflare-kv',
            snapshotsLoaded: true,
          };
          globalForCache.__simonServerStateCache = result;
          return result;
        }
      }
    } catch {
      // fallback ke local file / default opname
    }
  }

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
      const result: LoadedServerState = {
        config,
        daftarBerkas,
        riwayatUnggahan,
        source: 'local-file',
        snapshotsLoaded: true,
      };
      globalForCache.__simonServerStateCache = result;
      return result;
    }
  } catch {
    // fallback ke default opname
  }

  const def = buatDefaultState();
  const result: LoadedServerState = { ...def, source: 'default', snapshotsLoaded: true };
  globalForCache.__simonServerStateCache = result;
  return result;
}

function toDbBerkasRow(b: BerkasRecord) {
  return {
    id: b.id,
    rowExcel: b.rowExcel ?? null,
    noBerkas: b.noBerkas,
    tahun: b.tahun,
    berkas: b.berkas,
    noBerkasUkur: b.noBerkasUkur || '',
    nonUkur: b.nonUkur || '',
    nama: b.nama,
    desa: b.desa || '',
    kecamatanAsli: b.kecamatanAsli || '',
    kecamatan: b.kecamatan || '-',
    permohonan: b.permohonan || '-',
    namaPU: b.namaPU || '',
    tglSPKISO: b.tglSPKISO || '',
    tglSetorPUISO: b.tglSetorPUISO || '',
    namaPG: b.namaPG || '',
    korsubTematikISO: b.korsubTematikISO || '',
    korsubSurveiISO: b.korsubSurveiISO || '',
    kasiISO: b.kasiISO || '',
    posisiAsli: b.posisiAsli || '',
    statusStandar: b.statusStandar || 'Lainnya',
    petugas: b.petugas || '-',
    tanggalPosisiISO: b.tanggalPosisiISO || null,
    tanggalPosisiTeks: b.tanggalPosisiTeks || '-',
    keterangan: b.keterangan || '',
    alihmediaSU: b.alihmediaSU || '',
    tahunJanggal: Boolean(b.tahunJanggal),
    catatanTahunJanggal: b.catatanTahunJanggal || '',
    tanggalJanggal: Boolean(b.tanggalJanggal),
    catatanTanggalJanggal: b.catatanTanggalJanggal || '',
    berkasGanda: Boolean(b.berkasGanda),
    catatanGanda: b.catatanGanda || '',
    tidakDiUnggahanTerakhir: Boolean(b.tidakDiUnggahanTerakhir),
    tahapan: b.tahapan || [],
  };
}

export async function saveServerState(
  state: PersistedAppState,
  options?: { skipSnapshots?: boolean }
): Promise<'postgresql' | 'cloudflare-kv' | 'local-file'> {
  const prevCache = globalForCache.__simonServerStateCache;
  invalidateServerStateCache();
  const db = await getDbAsync();
  if (db) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ops: any[] = [];

    if (state.config) {
      ops.push(
        db
          .insert(pengaturanAplikasi)
          .values({
            key: 'simon_config',
            value: state.config,
          })
          .onConflictDoUpdate({
            target: pengaturanAplikasi.key,
            set: { value: state.config, updatedAt: new Date() },
          })
      );
    }

    ops.push(db.delete(berkas));
    const chunkSize = 250;
    for (let i = 0; i < state.daftarBerkas.length; i += chunkSize) {
      const chunk = state.daftarBerkas.slice(i, i + chunkSize).map(toDbBerkasRow);
      if (chunk.length > 0) ops.push(db.insert(berkas).values(chunk));
    }

    if (!options?.skipSnapshots && Array.isArray(state.riwayatUnggahan)) {
      ops.push(db.delete(riwayatSnapshots));
      for (const s of state.riwayatUnggahan) {
        ops.push(
          db.insert(riwayatSnapshots).values({
            id: s.id,
            waktu: s.waktu,
            namaFile: s.namaFile,
            pengunggah: s.pengunggah,
            jumlahValid: s.jumlahValid,
            daftarBerkasSnapshot: s.daftarBerkasSnapshot || [],
          })
        );
      }
    }

    if (ops.length > 0) {
      await db.batch(ops as [typeof ops[0], ...typeof ops]);
    }

    globalForCache.__simonServerStateCache = {
      ...state,
      source: 'postgresql',
      snapshotsLoaded: options?.skipSnapshots ? Boolean(prevCache?.snapshotsLoaded) : true,
    };
    return 'postgresql';
  }

  const kv = await getCloudflareKv();
  if (kv) {
    const writes: Promise<void>[] = [kv.put(KV_KEY_BERKAS, JSON.stringify(state.daftarBerkas))];
    if (state.config) {
      writes.push(kv.put(KV_KEY_CONFIG, JSON.stringify(state.config)));
    }
    if (!options?.skipSnapshots && Array.isArray(state.riwayatUnggahan)) {
      writes.push(kv.put(KV_KEY_RIWAYAT, JSON.stringify(state.riwayatUnggahan)));
    }
    await Promise.all(writes);
    globalForCache.__simonServerStateCache = {
      ...state,
      source: 'cloudflare-kv',
      snapshotsLoaded: true,
    };
    return 'cloudflare-kv';
  }

  if (process.env.VERCEL === '1' || process.cwd().startsWith('/var/task')) {
    throw new Error(
      'Database PostgreSQL belum aktif di server (DATABASE_URL belum dikonfigurasi di Environment Variables Vercel) dan filesystem serverless bersifat read-only.'
    );
  }

  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${STATE_FILE}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(state), 'utf8');
    await fs.rename(tmpFile, STATE_FILE);
    globalForCache.__simonServerStateCache = {
      ...state,
      source: 'local-file',
      snapshotsLoaded: true,
    };
    return 'local-file';
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT' || code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
      throw new Error(
        'Database PostgreSQL belum aktif (DATABASE_URL belum diset) dan direktori penyimpanan lokal bersifat read-only.'
      );
    }
    throw err;
  }
}

/**
 * Menyimpan 1 baris berkas (INSERT/UPDATE) beserta konfigurasi opsional tanpa menulis ulang seluruh tabel `berkas`.
 */
export async function upsertSingleBerkas(
  record: BerkasRecord,
  nextState: PersistedAppState,
  options?: { updateConfig?: boolean }
): Promise<'postgresql' | 'cloudflare-kv' | 'local-file'> {
  const prevCache = globalForCache.__simonServerStateCache;
  const db = await getDbAsync();
  if (db) {
    const rowVal = toDbBerkasRow(record);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ops: any[] = [
      db
        .insert(berkas)
        .values(rowVal)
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
            tidakDiUnggahanTerakhir: rowVal.tidakDiUnggahanTerakhir,
            tahapan: rowVal.tahapan,
            updatedAt: new Date(),
          },
        }),
    ];

    if (options?.updateConfig !== false && nextState.config) {
      ops.push(
        db
          .insert(pengaturanAplikasi)
          .values({
            key: 'simon_config',
            value: nextState.config,
          })
          .onConflictDoUpdate({
            target: pengaturanAplikasi.key,
            set: { value: nextState.config, updatedAt: new Date() },
          })
      );
    }

    await db.batch(ops as [typeof ops[0], ...typeof ops]);

    globalForCache.__simonServerStateCache = {
      ...nextState,
      source: 'postgresql',
      snapshotsLoaded: Boolean(prevCache?.snapshotsLoaded),
    };
    return 'postgresql';
  }

  return saveServerState(nextState, { skipSnapshots: true });
}

/**
 * Menghapus 1 baris berkas dari tabel `berkas` (dan menyimpan snapshot cadangan baru bila ada) tanpa menulis ulang seluruh tabel `berkas`.
 */
export async function deleteSingleBerkas(
  berkasId: string,
  nextState: PersistedAppState,
  options?: { newSnapshot?: RiwayatUnggahanItem; prunedSnapshotIds?: string[] }
): Promise<'postgresql' | 'cloudflare-kv' | 'local-file'> {
  const prevCache = globalForCache.__simonServerStateCache;
  const db = await getDbAsync();
  if (db) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ops: any[] = [db.delete(berkas).where(eq(berkas.id, berkasId))];

    if (options?.newSnapshot) {
      const s = options.newSnapshot;
      ops.push(
        db
          .insert(riwayatSnapshots)
          .values({
            id: s.id,
            waktu: s.waktu,
            namaFile: s.namaFile,
            pengunggah: s.pengunggah,
            jumlahValid: s.jumlahValid,
            daftarBerkasSnapshot: s.daftarBerkasSnapshot || [],
          })
          .onConflictDoNothing()
      );
    }

    if (options?.prunedSnapshotIds && options.prunedSnapshotIds.length > 0) {
      ops.push(
        db
          .delete(riwayatSnapshots)
          .where(inArray(riwayatSnapshots.id, options.prunedSnapshotIds))
      );
    }

    await db.batch(ops as [typeof ops[0], ...typeof ops]);

    globalForCache.__simonServerStateCache = {
      ...nextState,
      source: 'postgresql',
      snapshotsLoaded: options?.newSnapshot ? true : Boolean(prevCache?.snapshotsLoaded),
    };
    return 'postgresql';
  }

  return saveServerState(nextState);
}

/**
 * Menyimpan hanya `pengaturan_aplikasi` (`simon_config`) tanpa menghapus & menulis ulang tabel `berkas`.
 */
export async function saveConfigOnly(
  config: SimonConfig
): Promise<'postgresql' | 'cloudflare-kv' | 'local-file'> {
  const prevCache = globalForCache.__simonServerStateCache;
  const db = await getDbAsync();
  if (db) {
    await db
      .insert(pengaturanAplikasi)
      .values({
        key: 'simon_config',
        value: config,
      })
      .onConflictDoUpdate({
        target: pengaturanAplikasi.key,
        set: { value: config, updatedAt: new Date() },
      });

    if (prevCache) {
      globalForCache.__simonServerStateCache = {
        ...prevCache,
        config,
        source: 'postgresql',
      };
    }
    return 'postgresql';
  }

  const kv = await getCloudflareKv();
  if (kv) {
    await kv.put(KV_KEY_CONFIG, JSON.stringify(config));
    if (prevCache) {
      globalForCache.__simonServerStateCache = {
        ...prevCache,
        config,
        source: 'cloudflare-kv',
      };
    }
    return 'cloudflare-kv';
  }

  const current = prevCache ?? (await loadServerState());
  return saveServerState(
    {
      config,
      daftarBerkas: current.daftarBerkas,
      riwayatUnggahan: current.riwayatUnggahan,
    },
    { skipSnapshots: true }
  );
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
}): Promise<void> {
  try {
    const db = await getDbAsync();
    if (!db) return;
    await db.insert(berkasRiwayat).values({
      berkasId: entry.berkasId,
      diubahOleh: entry.diubahOleh,
      peran: entry.peran,
      posisiLama: entry.posisiLama ?? null,
      posisiBaru: entry.posisiBaru ?? null,
      statusLama: entry.statusLama ?? null,
      statusBaru: entry.statusBaru ?? null,
      keterangan: entry.keterangan || '',
    });
  } catch {
    // audit log best-effort
  }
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
          typeof rawLaporan.totalDuplikat === 'number' && rawLaporan.totalDuplikat > rawLaporan.daftarDuplikat.length
            ? rawLaporan.totalDuplikat
            : rawLaporan.daftarDuplikat.length >= 200 && stats.ganda > rawLaporan.daftarDuplikat.length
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
