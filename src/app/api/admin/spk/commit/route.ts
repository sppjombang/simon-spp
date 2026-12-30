import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import {
  evaluasiBerkasDenganAturan,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import {
  applySheetSyncMeta,
  isTwoWayBridgeConfigured,
  syncAppendSpkBatchToSheets,
} from '@/lib/google-sheets-bridge';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  insertSpkBatchBerkas,
  loadServerState,
} from '@/lib/server-store';
import {
  rapikanKecamatanSpk,
  rapikanSpasiTeksNama,
} from '@/lib/spk-engine';
import { parseJsonWithLimit, spkCommitBodySchema } from '@/lib/validation';
import type {
  BerkasRecord,
  SheetSyncStatusResult,
  SpkCommitResponse,
  SpkSkippedDuplicateItem,
  SpkVerifiedRow,
} from '@/types/simon';

export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, spkCommitBodySchema, {
      maxBytes: 512 * 1024,
      invalidMessage: 'Daftar berkas SPK yang dikirim tidak valid.',
    });

    const state = await loadServerState({ includeSnapshots: false, bypassCache: true });
    const config = state.config;
    const actor = auth.session.user?.username || 'admin';

    const existingDbMap = new Map<string, BerkasRecord>();
    for (const b of state.daftarBerkas) {
      const k1 = `${String(b.noBerkas || '').trim().toUpperCase()}/${String(b.tahun || '').trim()}`;
      if (k1 !== '/') existingDbMap.set(k1, b);
      const k2 = String(b.berkas || '').trim().toUpperCase().replace(/\s+/g, '');
      if (k2 && !existingDbMap.has(k2)) existingDbMap.set(k2, b);
    }

    const ctx = {
      tabelPemetaanStatus: config.tabelPemetaanStatus,
      tabelNamaPetugas: config.tabelNamaPetugas,
      petugasDikenal: new Set(config.petugasDikenal),
    };

    const skippedDuplicates: SpkSkippedDuplicateItem[] = [];
    const candidateRecords: BerkasRecord[] = [];
    const batchSeen = new Set<string>();

    for (const item of body.items) {
      const noBerkas = String(item.noBerkas || '').trim();
      const tahun = String(item.tahun || '').trim();
      const kunci = `${noBerkas}/${tahun}`;
      const kunciUpper = kunci.toUpperCase();

      const existing = existingDbMap.get(kunciUpper);
      if (existing) {
        skippedDuplicates.push({
          kunci,
          nama: item.nama,
          sumber: 'DATABASE',
          ...(typeof existing.rowExcel === 'number' ? { existingRowExcel: existing.rowExcel } : {}),
          alasan:
            typeof existing.rowExcel === 'number'
              ? `Sudah tercatat di OPNAME (baris ${existing.rowExcel})`
              : 'Sudah tercatat di database SIMON OPNAME',
        });
        continue;
      }

      if (batchSeen.has(kunciUpper)) {
        skippedDuplicates.push({
          kunci,
          nama: item.nama,
          sumber: 'DATABASE',
          alasan: 'Duplikat di dalam daftar pengiriman yang sama',
        });
        continue;
      }
      batchSeen.add(kunciUpper);

      const namaClean = rapikanSpasiTeksNama(item.nama);
      const desaClean = rapikanSpasiTeksNama(item.desa);
      const kecClean = rapikanKecamatanSpk(item.kecamatanAsli);
      const permClean = String(item.permohonan || '').trim().replace(/\s+/g, ' ');
      const puClean = rapikanSpasiTeksNama(item.namaPU);
      const tglSpk = String(item.tglSPKISO || '').trim();

      const record = evaluasiBerkasDenganAturan(
        {
          id: `spk-${randomUUID()}`,
          noBerkas,
          tahun,
          noBerkasUkur: kunci,
          nonUkur: '',
          nama: namaClean,
          desa: desaClean,
          kecamatanAsli: kecClean,
          permohonan: permClean,
          namaPU: puClean,
          tglSPKISO: tglSpk,
          tglSetorPUISO: '',
          namaPG: '',
          korsubTematikISO: '',
          korsubSurveiISO: '',
          kasiISO: '',
          posisiAsli: puClean,
          tanggalPosisiISO: tglSpk,
          keterangan: '',
          alihmediaSU: '',
          catatanTahunJanggal: '',
          catatanTanggalJanggal: '',
          berkasGanda: false,
          catatanGanda: '',
          tidakDiUnggahanTerakhir: false,
        },
        ctx
      );

      candidateRecords.push(record);
    }

    if (candidateRecords.length === 0) {
      const resp: SpkCommitResponse & { shellMeta: ReturnType<typeof buildShellMeta> } = {
        ok: true,
        code: 'ALL_DUPLICATES',
        message: 'Seluruh berkas yang dipilih sudah tercatat di OPNAME. Tidak ada baris baru ditambahkan.',
        insertedCount: 0,
        insertedRecords: [],
        verifiedRows: [],
        skippedDuplicates,
        sheetSync: { attempted: false, ok: true, message: 'Tidak ada data baru untuk dikirim.' },
        shellMeta: buildShellMeta(state),
      };
      return NextResponse.json(resp, { headers: { 'Cache-Control': 'no-store' } });
    }

    let recordsToPersist = candidateRecords;
    let verifiedRows: SpkVerifiedRow[] = [];
    let sheetSync: SheetSyncStatusResult = { attempted: false, ok: true };
    let sheetRange: { startRow: number; endRow: number; sheetName: string } | undefined;
    let nextGsConfig = config.googleSheet;

    if (!body.skipSheetsSync && isTwoWayBridgeConfigured(config.googleSheet) && config.googleSheet) {
      const batchRes = await syncAppendSpkBatchToSheets(config.googleSheet, candidateRecords);

      if (!batchRes.ok) {
        const resp: SpkCommitResponse = {
          ok: false,
          code: batchRes.code === 'APPS_SCRIPT_OUTDATED' ? 'APPS_SCRIPT_OUTDATED' : 'SHEETS_ERROR',
          message: batchRes.message,
          insertedCount: 0,
          insertedRecords: [],
          verifiedRows: [],
          skippedDuplicates,
          sheetSync: {
            attempted: true,
            ok: false,
            message: batchRes.message,
          },
        };
        return NextResponse.json(resp, {
          status: batchRes.status || 502,
          headers: { 'Cache-Control': 'no-store' },
        });
      }

      for (const dup of batchRes.skippedDuplicates) {
        skippedDuplicates.push({
          kunci: dup.berkas || `${dup.noBerkas || ''}/${dup.tahun || ''}`,
          nama: dup.nama || '',
          sumber: 'GOOGLE_SHEETS',
          ...(typeof dup.existingRowExcel === 'number'
            ? { existingRowExcel: dup.existingRowExcel }
            : {}),
          alasan:
            dup.reason ||
            (typeof dup.existingRowExcel === 'number'
              ? `Sudah ada pada baris ${dup.existingRowExcel} di Google Sheets`
              : 'Sudah tercatat di Google Sheets'),
        });
      }

      const rowById = new Map<string, number>();
      const rowByBerkas = new Map<string, number>();
      for (const ins of batchRes.insertedRows) {
        if (ins.id) rowById.set(ins.id, ins.rowExcel);
        if (ins.berkas) rowByBerkas.set(ins.berkas.toUpperCase(), ins.rowExcel);
      }

      recordsToPersist = candidateRecords
        .filter((rec) => rowById.has(rec.id) || rowByBerkas.has(rec.berkas.toUpperCase()))
        .map((rec) => {
          const rowExcel = rowById.get(rec.id) ?? rowByBerkas.get(rec.berkas.toUpperCase());
          return typeof rowExcel === 'number' ? { ...rec, rowExcel } : rec;
        });

      verifiedRows = batchRes.verifiedRows;
      if (
        typeof batchRes.startRow === 'number' &&
        typeof batchRes.endRow === 'number' &&
        batchRes.insertedCount > 0
      ) {
        sheetRange = {
          startRow: batchRes.startRow,
          endRow: batchRes.endRow,
          sheetName: batchRes.sheetName,
        };
      }

      sheetSync = {
        attempted: true,
        ok: true,
        action: batchRes.insertedCount > 0 ? 'inserted' : 'noop',
        rowExcel: batchRes.startRow,
        message:
          batchRes.insertedCount > 0
            ? `${batchRes.insertedCount} berkas SPK ditambahkan ke tab ${batchRes.sheetName} (baris ${batchRes.startRow}-${batchRes.endRow}) dan terverifikasi.`
            : 'Seluruh berkas ternyata sudah tercatat di Google Sheets OPNAME.',
      };

      nextGsConfig = applySheetSyncMeta(
        config.googleSheet,
        sheetSync,
        `Input SPK (${batchRes.insertedCount} berkas)`
      );
    }

    const nextPetugasDikenal = [...config.petugasDikenal];
    let configChanged = Boolean(nextGsConfig && nextGsConfig !== config.googleSheet);
    for (const rec of recordsToPersist) {
      if (
        rec.statusStandar === 'Diproses SPP' &&
        rec.petugas !== '-' &&
        !nextPetugasDikenal.includes(rec.petugas)
      ) {
        nextPetugasDikenal.push(normalisasiNamaTeks(rec.petugas));
        configChanged = true;
      }
    }

    const nextConfig = configChanged
      ? {
          ...config,
          petugasDikenal: nextPetugasDikenal,
          ...(nextGsConfig ? { googleSheet: nextGsConfig } : {}),
        }
      : undefined;

    await insertSpkBatchBerkas(recordsToPersist, {
      actor,
      updateConfig: nextConfig,
      syncRuntimePatch: nextGsConfig
        ? {
            lastPushText: nextGsConfig.terakhirKirim ?? null,
            lastStatusMessage: nextGsConfig.statusSinkronTerakhir ?? null,
          }
        : undefined,
      auditKeterangan: sheetRange
        ? `Input SPK dari Data Ukur (baris ${sheetRange.startRow}-${sheetRange.endRow} tab ${sheetRange.sheetName})`
        : 'Input SPK dari Data Ukur',
    });

    const nextState = {
      ...state,
      config: nextConfig ?? state.config,
      daftarBerkas: [...recordsToPersist, ...state.daftarBerkas],
    };

    logInfo('admin.spk.committed', {
      requestId,
      actor,
      requested: body.items.length,
      insertedCount: recordsToPersist.length,
      skippedDuplicatesCount: skippedDuplicates.length,
      sheetRange,
    });

    const message =
      recordsToPersist.length === 0
        ? 'Seluruh berkas ternyata sudah tercatat di Google Sheets OPNAME.'
        : sheetRange
        ? `Berhasil mencatat ${recordsToPersist.length} berkas SPK ke tab ${sheetRange.sheetName} (baris ${sheetRange.startRow}-${sheetRange.endRow}) dan database SIMON.`
        : `Berhasil mencatat ${recordsToPersist.length} berkas SPK ke database SIMON.`;

    const resp: SpkCommitResponse & { shellMeta: ReturnType<typeof buildShellMeta> } = {
      ok: true,
      ...(recordsToPersist.length === 0 ? { code: 'ALL_DUPLICATES' as const } : {}),
      message,
      insertedCount: recordsToPersist.length,
      insertedRecords: recordsToPersist,
      verifiedRows,
      skippedDuplicates,
      sheetSync,
      ...(sheetRange ? { sheetRange } : {}),
      shellMeta: buildShellMeta(nextState),
    };

    return NextResponse.json(resp, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/spk/commit',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal menyimpan batch berkas SPK.',
    });
  }
}
