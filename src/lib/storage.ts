import {
  DEFAULT_IZIN_KETERANGAN,
  DEFAULT_NAMA_PETUGAS,
  DEFAULT_PEMETAAN_STATUS,
  DEFAULT_SPK_PEMETAAN_PERMOHONAN,
  DEFAULT_SPK_PEMETAAN_PU,
  DEFAULT_TAMPILAN_KOLOM_USER,
} from '@/data/constants';
import { DEFAULT_PETUGAS_DIKENAL } from '@/data/opname-seed';
import { hidrasiDataOpname } from '@/lib/opname-seed-loader';
import type {
  AnomaliJanggalTemuan,
  DuplikatTemuan,
  GoogleSheetConfig,
  GoogleSheetSyncMode,
  IzinKeterangan,
  LaporanTemuanSync,
  PemetaanStatus,
  PersistedAppState,
  RiwayatUnggahanItem,
  SimonConfig,
  SpkConfig,
  SpkMappingItem,
  TampilanKolomUser,
} from '@/types/simon';

export function buatDefaultSpkConfig(): SpkConfig {
  return {
    pemetaanPU: structuredClone(DEFAULT_SPK_PEMETAAN_PU),
    pemetaanPermohonan: structuredClone(DEFAULT_SPK_PEMETAAN_PERMOHONAN),
  };
}

function normalisasiSpkMappingList(
  raw: unknown,
  fallback: SpkMappingItem[]
): SpkMappingItem[] {
  if (!Array.isArray(raw)) return structuredClone(fallback);
  const seen = new Set<string>();
  const out: SpkMappingItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const mentah = String(r.mentah ?? '').trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 200);
    const standar = String(r.standar ?? '').trim().replace(/\s+/g, ' ').slice(0, 240);
    if (!mentah || !standar || seen.has(mentah)) continue;
    seen.add(mentah);
    out.push({ mentah, standar });
  }
  return out;
}

export function migrasiSpkConfig(raw: unknown): SpkConfig {
  if (!raw || typeof raw !== 'object') return buatDefaultSpkConfig();
  const r = raw as Record<string, unknown>;
  return {
    pemetaanPU: normalisasiSpkMappingList(r.pemetaanPU, DEFAULT_SPK_PEMETAAN_PU),
    pemetaanPermohonan: normalisasiSpkMappingList(
      r.pemetaanPermohonan,
      DEFAULT_SPK_PEMETAAN_PERMOHONAN
    ),
  };
}

export function buatDefaultConfig(): SimonConfig {
  return {
    izinKeterangan: { ...DEFAULT_IZIN_KETERANGAN },
    tampilanKolomUser: { ...DEFAULT_TAMPILAN_KOLOM_USER },
    spkConfig: buatDefaultSpkConfig(),
    tabelPemetaanStatus: structuredClone(DEFAULT_PEMETAAN_STATUS),
    tabelNamaPetugas: structuredClone(DEFAULT_NAMA_PETUGAS),
    petugasDikenal: [...DEFAULT_PETUGAS_DIKENAL],
    versiUnggahanAktif: 'opname-bawaan',
  };
}

export function migrasiIzinKeterangan(raw: unknown): IzinKeterangan {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_IZIN_KETERANGAN };
  const r = raw as Record<string, unknown>;
  const userVal =
    typeof r.USER === 'boolean'
      ? r.USER
      : typeof r.LOKET === 'boolean' || typeof r.PHP === 'boolean'
      ? Boolean(r.LOKET ?? true) && Boolean(r.PHP ?? true)
      : true;
  return {
    ADMIN: true,
    USER: userVal,
  };
}

export function migrasiTampilanKolomUser(
  raw: unknown,
  fallbackKeterangan = true
): TampilanKolomUser {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_TAMPILAN_KOLOM_USER,
      keterangan: fallbackKeterangan,
    };
  }
  const r = raw as Record<string, unknown>;
  return {
    keterangan: typeof r.keterangan === 'boolean' ? r.keterangan : fallbackKeterangan,
    lamaDiPosisiTerakhir:
      typeof r.lamaDiPosisiTerakhir === 'boolean'
        ? r.lamaDiPosisiTerakhir
        : DEFAULT_TAMPILAN_KOLOM_USER.lamaDiPosisiTerakhir,
    statusStandar:
      typeof r.statusStandar === 'boolean'
        ? r.statusStandar
        : DEFAULT_TAMPILAN_KOLOM_USER.statusStandar,
    tulisanAsliPosisi:
      typeof r.tulisanAsliPosisi === 'boolean'
        ? r.tulisanAsliPosisi
        : DEFAULT_TAMPILAN_KOLOM_USER.tulisanAsliPosisi,
  };
}

export function migrasiGoogleSheetConfig(raw: unknown): GoogleSheetConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const url = typeof r.url === 'string' ? r.url.trim().slice(0, 500) : '';
  const appsScriptUrl =
    typeof r.appsScriptUrl === 'string' && r.appsScriptUrl.trim()
      ? r.appsScriptUrl.trim().slice(0, 500)
      : undefined;
  if (!url && !appsScriptUrl) return undefined;

  const namaSheet = typeof r.namaSheet === 'string' ? r.namaSheet.trim().slice(0, 120) : '';
  const terakhirTarik =
    typeof r.terakhirTarik === 'string' && r.terakhirTarik.trim()
      ? r.terakhirTarik.trim().slice(0, 80)
      : undefined;
  const mode: GoogleSheetSyncMode =
    r.mode === 'TWO_WAY_APPS_SCRIPT' || (!url && Boolean(appsScriptUrl))
      ? 'TWO_WAY_APPS_SCRIPT'
      : 'ONE_WAY_URL';
  const bridgeToken =
    typeof r.bridgeToken === 'string' && r.bridgeToken.trim()
      ? r.bridgeToken.trim().slice(0, 160)
      : undefined;
  const autoPushKelola =
    typeof r.autoPushKelola === 'boolean' ? r.autoPushKelola : true;
  const terakhirKirim =
    typeof r.terakhirKirim === 'string' && r.terakhirKirim.trim()
      ? r.terakhirKirim.trim().slice(0, 80)
      : undefined;
  const statusSinkronTerakhir =
    typeof r.statusSinkronTerakhir === 'string' && r.statusSinkronTerakhir.trim()
      ? r.statusSinkronTerakhir.trim().slice(0, 240)
      : undefined;
  const autoSyncEnabled = typeof r.autoSyncEnabled === 'boolean' ? r.autoSyncEnabled : false;
  const rawInterval = Number(r.autoSyncIntervalMinutes);
  const autoSyncIntervalMinutes =
    Number.isFinite(rawInterval) && rawInterval >= 1
      ? Math.min(1440, Math.round(rawInterval))
      : 15;
  const lastAutoSyncAtISO =
    typeof r.lastAutoSyncAtISO === 'string' && r.lastAutoSyncAtISO.trim()
      ? r.lastAutoSyncAtISO.trim().slice(0, 64)
      : undefined;
  const lastSyncedContentHash =
    typeof r.lastSyncedContentHash === 'string' && r.lastSyncedContentHash.trim()
      ? r.lastSyncedContentHash.trim().slice(0, 128)
      : undefined;

  return {
    url,
    namaSheet,
    mode,
    autoPushKelola,
    autoSyncEnabled,
    autoSyncIntervalMinutes,
    ...(terakhirTarik ? { terakhirTarik } : {}),
    ...(appsScriptUrl ? { appsScriptUrl } : {}),
    ...(bridgeToken ? { bridgeToken } : {}),
    ...(terakhirKirim ? { terakhirKirim } : {}),
    ...(statusSinkronTerakhir ? { statusSinkronTerakhir } : {}),
    ...(lastAutoSyncAtISO ? { lastAutoSyncAtISO } : {}),
    ...(lastSyncedContentHash ? { lastSyncedContentHash } : {}),
  };
}

export function migrasiLaporanSync(raw: unknown): LaporanTemuanSync | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim().slice(0, 120) : '';
  if (!id) return undefined;

  const sumber =
    r.sumber === 'AUTO_SYNC' || r.sumber === 'MANUAL_SYNC' || r.sumber === 'IMPOR_EXCEL'
      ? r.sumber
      : 'AUTO_SYNC';

  const daftarDuplikat: DuplikatTemuan[] = Array.isArray(r.daftarDuplikat)
    ? r.daftarDuplikat
        .filter((d): d is DuplikatTemuan => Boolean(d && typeof d === 'object'))
        .slice(0, 200)
        .map((d) => ({
          kunci: String(d.kunci || ''),
          jumlah: Number(d.jumlah) || 0,
          terpilihBaris: Number(d.terpilihBaris) || 0,
          detail: String(d.detail || ''),
        }))
    : [];

  const daftarAnomaliJanggal: AnomaliJanggalTemuan[] = Array.isArray(r.daftarAnomaliJanggal)
    ? r.daftarAnomaliJanggal
        .filter((a): a is AnomaliJanggalTemuan => Boolean(a && typeof a === 'object'))
        .slice(0, 250)
        .map((a) => ({
          kunci: String(a.kunci || ''),
          baris: Number(a.baris) || 0,
          alasan: String(a.alasan || ''),
        }))
    : [];

  const namaBaruList: [string, number][] = Array.isArray(r.namaBaruList)
    ? r.namaBaruList
        .filter((item): item is [string, number] => Array.isArray(item) && item.length >= 2)
        .slice(0, 100)
        .map(([nama, cnt]) => [String(nama || ''), Number(cnt) || 0])
    : [];

  const rawDuplikatCount = Array.isArray(r.daftarDuplikat) ? r.daftarDuplikat.length : 0;
  const rawJanggalCount = Array.isArray(r.daftarAnomaliJanggal) ? r.daftarAnomaliJanggal.length : 0;
  const rawNamaBaruCount = Array.isArray(r.namaBaruList) ? r.namaBaruList.length : 0;
  const parsedTotalDuplikat =
    typeof r.totalDuplikat === 'number' && Number.isFinite(r.totalDuplikat)
      ? Math.max(daftarDuplikat.length, Math.round(r.totalDuplikat))
      : Math.max(daftarDuplikat.length, rawDuplikatCount);
  const parsedTotalJanggal =
    typeof r.totalAnomaliJanggal === 'number' && Number.isFinite(r.totalAnomaliJanggal)
      ? Math.max(daftarAnomaliJanggal.length, Math.round(r.totalAnomaliJanggal))
      : Math.max(daftarAnomaliJanggal.length, rawJanggalCount);
  const parsedTotalNamaBaru =
    typeof r.totalNamaBaru === 'number' && Number.isFinite(r.totalNamaBaru)
      ? Math.max(namaBaruList.length, Math.round(r.totalNamaBaru))
      : Math.max(namaBaruList.length, rawNamaBaruCount);

  return {
    id,
    waktuISO: typeof r.waktuISO === 'string' ? r.waktuISO : '',
    waktuTeks: typeof r.waktuTeks === 'string' ? r.waktuTeks : '',
    sumber,
    namaFile: typeof r.namaFile === 'string' ? r.namaFile : '',
    jumlahValid: Number(r.jumlahValid) || 0,
    barisKosongDilewati: Number(r.barisKosongDilewati) || 0,
    barisErrorDilewati: Number(r.barisErrorDilewati) || 0,
    berkasHilangCount: Number(r.berkasHilangCount) || 0,
    totalDuplikat: parsedTotalDuplikat,
    totalAnomaliJanggal: parsedTotalJanggal,
    totalNamaBaru: parsedTotalNamaBaru,
    daftarDuplikat,
    daftarAnomaliJanggal,
    namaBaruList,
    sudahDitinjau: Boolean(r.sudahDitinjau),
  };
}

export function migrasiConfigPemetaan(rawList: PemetaanStatus[]): PemetaanStatus[] {
  return rawList
    .filter((m) => {
      const kodeNorm = String(m.kodeExcel || '').trim().toUpperCase().replace(/\s+/g, ' ');
      return !/^ALIH\s*MEDIA\b/.test(kodeNorm);
    })
    .map((m) => {
      const kodeNorm = String(m.kodeExcel || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (
        kodeNorm === 'SP BA' &&
        m.statusStandar === 'Lainnya' &&
        (!m.keterangan || /menunggu konfirmasi/i.test(m.keterangan))
      ) {
        return {
          ...m,
          statusStandar: 'SP BA',
          keterangan: 'Surat Pernyataan dan Berita Acara',
        };
      }
      if (
        kodeNorm === '307' &&
        m.statusStandar === 'Lainnya' &&
        (!m.keterangan || /menunggu konfirmasi/i.test(m.keterangan))
      ) {
        return {
          ...m,
          statusStandar: '307',
          keterangan: 'Proses selesai dari SPP sebelum ke LOKET dan PHP',
        };
      }
      if (kodeNorm === 'LOKET' && m.statusStandar === 'PHP') {
        return { ...m, statusStandar: 'LOKET' };
      }
      if (m.statusStandar === 'Selesai' || m.statusStandar === 'Selesai PHP') {
        return { ...m, statusStandar: 'PHP' };
      }
      if (m.statusStandar === 'Di Loket') {
        return { ...m, statusStandar: 'LOKET' };
      }
      return m;
    });
}

export function buatDefaultState(): PersistedAppState {
  const config = buatDefaultConfig();
  const ctx = {
    tabelPemetaanStatus: config.tabelPemetaanStatus,
    tabelNamaPetugas: config.tabelNamaPetugas,
    petugasDikenal: new Set(config.petugasDikenal),
  };
  const daftarBerkas = hidrasiDataOpname(ctx);
  const riwayatUnggahan: RiwayatUnggahanItem[] = [
    {
      id: 'opname-bawaan',
      waktu: 'Data Awal Sheet OPNAME',
      namaFile: 'Opname Berkas SP 2026.xlsx (Sheet OPNAME)',
      pengunggah: 'Data Bawaan Excel',
      jumlahValid: daftarBerkas.length,
      daftarBerkasSnapshot: structuredClone(daftarBerkas),
    },
  ];
  return { config, daftarBerkas, riwayatUnggahan };
}
