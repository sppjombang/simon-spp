import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import {
  evaluasiBerkasDenganAturan,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import {
  buatRingkasanBerkasAudit,
  buatSnapshotAuditBerkas,
  formatBerkasLabel,
  formatWilayahRingkas,
  SUMBER_AUDIT_KELOLA,
} from '@/lib/change-diff';
import {
  applySheetSyncMeta,
  isTwoWayAutoPushEnabled,
  syncUpsertBerkasToSheets,
} from '@/lib/google-sheets-bridge';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  getCachedRingkasBerkas,
  getCachedStats,
  getConfigOnly,
  getVersiAktifMeta,
  loadServerState,
  logBerkasAudit,
  updateSyncRuntimeMeta,
  upsertSingleBerkas,
} from '@/lib/server-store';
import { createBerkasSchema, parseJsonWithLimit } from '@/lib/validation';
import type { SheetSyncStatusResult } from '@/types/simon';

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const state = await loadServerState({ includeSnapshots: false });
    const daftarBerkas = getCachedRingkasBerkas(state);
    const stats = getCachedStats(state);
    const versiAktifObj = getVersiAktifMeta(
      state.riwayatUnggahan,
      state.config.versiUnggahanAktif
    );

    return NextResponse.json(
      {
        daftarBerkas,
        tabelPemetaanStatus: state.config.tabelPemetaanStatus,
        tabelNamaPetugas: state.config.tabelNamaPetugas,
        petugasDikenal: state.config.petugasDikenal,
        stats,
        versiAktifObj,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/berkas',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat data Kelola Berkas.',
    });
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: payload } = await parseJsonWithLimit(request, createBerkasSchema, {
      maxBytes: 128 * 1024,
      invalidMessage: 'Nomor berkas, tahun, dan nama pemohon wajib diisi.',
    });

    const config = await getConfigOnly();
    const ctx = {
      tabelPemetaanStatus: config.tabelPemetaanStatus,
      tabelNamaPetugas: config.tabelNamaPetugas,
      petugasDikenal: new Set(config.petugasDikenal),
    };

    const recordBaru = evaluasiBerkasDenganAturan(
      {
        id: `web-${randomUUID()}`,
        noBerkas: payload.noBerkas,
        tahun: payload.tahun,
        noBerkasUkur: payload.noBerkasUkur,
        nonUkur: payload.nonUkur,
        nama: payload.nama,
        desa: payload.desa,
        kecamatanAsli: payload.kecamatanAsli,
        permohonan: payload.permohonan,
        namaPU: payload.namaPU,
        tglSPKISO: payload.tglSPKISO,
        tglSetorPUISO: payload.tglSetorPUISO,
        namaPG: payload.namaPG,
        korsubTematikISO: payload.korsubTematikISO,
        korsubSurveiISO: payload.korsubSurveiISO,
        kasiISO: payload.kasiISO,
        posisiAsli: payload.posisiAsli,
        tanggalPosisiISO: payload.tanggalPosisiISO,
        keterangan: payload.keterangan,
        alihmediaSU: '',
        catatanTahunJanggal: '',
        catatanTanggalJanggal: '',
        berkasGanda: false,
        catatanGanda: '',
        tidakDiUnggahanTerakhir: false,
      },
      ctx
    );

    const nextPetugasDikenal = [...config.petugasDikenal];
    let petugasDikenalBerubah = false;
    if (
      recordBaru.statusStandar === 'Diproses SPP' &&
      recordBaru.petugas !== '-' &&
      !nextPetugasDikenal.includes(recordBaru.petugas)
    ) {
      nextPetugasDikenal.push(normalisasiNamaTeks(recordBaru.petugas));
      petugasDikenalBerubah = true;
    }

    const actor = auth.session.user?.username || 'admin';
    const nextConfigBase = petugasDikenalBerubah
      ? { ...config, petugasDikenal: nextPetugasDikenal }
      : config;

    const [saved] = await Promise.all([
      upsertSingleBerkas(recordBaru, {
        updateConfig: petugasDikenalBerubah ? nextConfigBase : undefined,
        updatedBy: actor,
      }),
      logBerkasAudit({
        berkasId: recordBaru.id,
        diubahOleh: actor,
        peran: 'ADMIN',
        aksi: 'TAMBAH',
        sumber: SUMBER_AUDIT_KELOLA,
        berkasLabel: formatBerkasLabel(recordBaru),
        namaPemohon: recordBaru.nama,
        wilayah: formatWilayahRingkas(recordBaru.desa, recordBaru.kecamatanAsli || recordBaru.kecamatan),
        posisiBaru: recordBaru.posisiAsli,
        statusBaru: recordBaru.statusStandar,
        keterangan: 'Tambah berkas baru',
        detailPerubahan: {
          fields: [],
          ringkasan: buatRingkasanBerkasAudit(recordBaru),
          snapshotSebelum: null,
          snapshotSesudah: buatSnapshotAuditBerkas(recordBaru),
        },
      }),
    ]);

    let sheetSync: SheetSyncStatusResult = { attempted: false, ok: true };
    let finalRecord = { ...recordBaru, version: saved.version };
    if (config.googleSheet && isTwoWayAutoPushEnabled(config.googleSheet)) {
      sheetSync = await syncUpsertBerkasToSheets(config.googleSheet, finalRecord);
      const nextGsCfg = applySheetSyncMeta(
        config.googleSheet,
        sheetSync,
        `Tambah ${finalRecord.berkas}`
      );
      const nextSyncedConfig = {
        ...nextConfigBase,
        googleSheet: nextGsCfg,
      };
      if (sheetSync.ok && typeof sheetSync.rowExcel === 'number') {
        finalRecord = { ...finalRecord, rowExcel: sheetSync.rowExcel };
        const resynced = await upsertSingleBerkas(finalRecord, { updatedBy: actor });
        finalRecord.version = resynced.version;
      }
      await updateSyncRuntimeMeta(
        {
          lastPushText: nextGsCfg.terakhirKirim ?? null,
          lastStatusMessage: nextGsCfg.statusSinkronTerakhir ?? null,
        },
        nextSyncedConfig
      );
    }

    logInfo('admin.berkas.created', {
      requestId,
      actor,
      id: finalRecord.id,
      berkas: finalRecord.berkas,
      sheetSyncOk: sheetSync.ok,
    });

    return NextResponse.json(
      {
        ok: true,
        berkas: finalRecord,
        petugasDikenal: nextPetugasDikenal,
        sheetSync,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/berkas',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal menambah berkas.',
    });
  }
}
