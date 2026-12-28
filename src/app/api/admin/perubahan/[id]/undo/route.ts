import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { evaluasiBerkasDenganAturan } from '@/lib/berkas-engine';
import {
  buatRingkasanBerkasAudit,
  buatSnapshotAuditBerkas,
  formatBerkasLabel,
  formatWilayahRingkas,
  hitungDiffBerkas,
  SUMBER_AUDIT_KELOLA,
} from '@/lib/change-diff';
import {
  applySheetSyncMeta,
  isTwoWayAutoPushEnabled,
  syncDeleteBerkasFromSheets,
  syncUpdateBerkasToSheets,
  syncUpsertBerkasToSheets,
} from '@/lib/google-sheets-bridge';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  deleteSingleBerkas,
  getAuditEntryById,
  getSingleBerkasById,
  loadServerState,
  logBerkasAudit,
  markAuditEntryUndone,
  updateSyncRuntimeMeta,
  upsertSingleBerkas,
} from '@/lib/server-store';
import type { BerkasAuditSnapshot, BerkasRecord, SheetSyncStatusResult } from '@/types/simon';

function hydrateFromSnapshot(
  snap: BerkasAuditSnapshot,
  existing: BerkasRecord | null,
  ctx: {
    tabelPemetaanStatus: Parameters<typeof evaluasiBerkasDenganAturan>[1]['tabelPemetaanStatus'];
    tabelNamaPetugas: Parameters<typeof evaluasiBerkasDenganAturan>[1]['tabelNamaPetugas'];
    petugasDikenal: Set<string>;
  }
): BerkasRecord {
  return evaluasiBerkasDenganAturan(
    {
      id: snap.id,
      ...(typeof snap.rowExcel === 'number'
        ? { rowExcel: snap.rowExcel }
        : typeof existing?.rowExcel === 'number'
        ? { rowExcel: existing.rowExcel }
        : {}),
      noBerkas: snap.noBerkas,
      tahun: snap.tahun,
      noBerkasUkur: snap.noBerkasUkur,
      nonUkur: snap.nonUkur,
      nama: snap.nama,
      desa: snap.desa,
      kecamatanAsli: snap.kecamatanAsli || (snap.kecamatan === '-' ? '' : snap.kecamatan),
      permohonan: snap.permohonan,
      namaPU: snap.namaPU,
      tglSPKISO: snap.tglSPKISO,
      tglSetorPUISO: snap.tglSetorPUISO,
      namaPG: snap.namaPG,
      korsubTematikISO: snap.korsubTematikISO,
      korsubSurveiISO: snap.korsubSurveiISO,
      kasiISO: snap.kasiISO,
      posisiAsli: snap.posisiAsli,
      tanggalPosisiISO: snap.tanggalPosisiISO ?? '',
      keterangan: snap.keterangan,
      alihmediaSU: snap.alihmediaSU,
      catatanTahunJanggal: existing?.catatanTahunJanggal ?? '',
      catatanTanggalJanggal: existing?.catatanTanggalJanggal ?? '',
      berkasGanda: existing?.berkasGanda ?? false,
      catatanGanda: existing?.catatanGanda ?? '',
      ...(existing?.kemunculanGanda ? { kemunculanGanda: existing.kemunculanGanda } : {}),
      tidakDiUnggahanTerakhir: existing?.tidakDiUnggahanTerakhir ?? false,
    },
    ctx
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const auditId = Number(rawId);
    if (!Number.isInteger(auditId) || auditId <= 0) {
      return NextResponse.json(
        { ok: false, message: 'ID catatan perubahan tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const entry = await getAuditEntryById(auditId);
    if (!entry) {
      return NextResponse.json(
        { ok: false, message: 'Catatan perubahan tidak ditemukan atau sudah melewati batas 7 hari.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (entry.detailPerubahan.undoneAtISO) {
      return NextResponse.json(
        { ok: false, message: 'Perubahan ini sudah pernah di-Undo sebelumnya.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (!entry.bisaUndo) {
      return NextResponse.json(
        {
          ok: false,
          message:
            'Catatan lama ini belum memiliki snapshot lengkap sehingga tidak dapat di-Undo otomatis.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const actor = auth.session.user?.username || 'admin';
    const { berkas: existing, config } = await getSingleBerkasById(entry.berkasId);
    const ctx = {
      tabelPemetaanStatus: config.tabelPemetaanStatus,
      tabelNamaPetugas: config.tabelNamaPetugas,
      petugasDikenal: new Set(config.petugasDikenal),
    };

    let sheetSync: SheetSyncStatusResult = { attempted: false, ok: true };
    let message = '';
    let restoredBerkas: BerkasRecord | null = null;
    let undoAuditId: number | null = null;

    if (entry.aksi === 'UBAH') {
      const beforeSnap = entry.detailPerubahan.snapshotSebelum;
      if (!beforeSnap) {
        return NextResponse.json(
          { ok: false, message: 'Snapshot sebelum perubahan tidak tersedia.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const restored = hydrateFromSnapshot(beforeSnap, existing, ctx);
      const saved = await upsertSingleBerkas(restored, { updatedBy: actor });
      restoredBerkas = { ...restored, version: saved.version };

      const diffFields = existing ? hitungDiffBerkas(existing, restoredBerkas) : [];
      undoAuditId = await logBerkasAudit({
        berkasId: restoredBerkas.id,
        diubahOleh: actor,
        peran: 'ADMIN',
        aksi: existing ? 'UBAH' : 'TAMBAH',
        sumber: SUMBER_AUDIT_KELOLA,
        berkasLabel: formatBerkasLabel(restoredBerkas),
        namaPemohon: restoredBerkas.nama,
        wilayah: formatWilayahRingkas(
          restoredBerkas.desa,
          restoredBerkas.kecamatanAsli || restoredBerkas.kecamatan
        ),
        posisiLama: existing?.posisiAsli ?? null,
        posisiBaru: restoredBerkas.posisiAsli,
        statusLama: existing?.statusStandar ?? null,
        statusBaru: restoredBerkas.statusStandar,
        keterangan: `Undo perubahan #${entry.id}`,
        detailPerubahan: {
          mode: 'edit_berkas',
          fields: diffFields,
          ...(!existing ? { ringkasan: buatRingkasanBerkasAudit(restoredBerkas) } : {}),
          snapshotSebelum: existing ? buatSnapshotAuditBerkas(existing) : null,
          snapshotSesudah: buatSnapshotAuditBerkas(restoredBerkas),
          isUndo: true,
          undoFromAuditId: entry.id,
        },
      });

      if (config.googleSheet && isTwoWayAutoPushEnabled(config.googleSheet)) {
        sheetSync = existing
          ? await syncUpdateBerkasToSheets(config.googleSheet, restoredBerkas, {
              prevBerkas: existing.berkas,
              prevNoBerkas: existing.noBerkas,
              prevTahun: existing.tahun,
              prevNoBerkasUkur: existing.noBerkasUkur,
              prevNonUkur: existing.nonUkur,
              prevNama: existing.nama,
            })
          : await syncUpsertBerkasToSheets(config.googleSheet, restoredBerkas);

        const nextGsCfg = applySheetSyncMeta(
          config.googleSheet,
          sheetSync,
          `Undo ${restoredBerkas.berkas}`
        );
        if (sheetSync.ok && typeof sheetSync.rowExcel === 'number' && sheetSync.rowExcel !== restoredBerkas.rowExcel) {
          restoredBerkas = { ...restoredBerkas, rowExcel: sheetSync.rowExcel };
          const resynced = await upsertSingleBerkas(restoredBerkas, { updatedBy: actor });
          restoredBerkas.version = resynced.version;
        }
        await updateSyncRuntimeMeta(
          {
            lastPushText: nextGsCfg.terakhirKirim ?? null,
            lastStatusMessage: nextGsCfg.statusSinkronTerakhir ?? null,
          },
          { ...config, googleSheet: nextGsCfg }
        );
      }

      message = `Berkas ${restoredBerkas.berkas} berhasil dikembalikan ke kondisi sebelum perubahan.`;
    } else if (entry.aksi === 'HAPUS') {
      const beforeSnap = entry.detailPerubahan.snapshotSebelum;
      if (!beforeSnap) {
        return NextResponse.json(
          { ok: false, message: 'Snapshot berkas sebelum dihapus tidak tersedia.' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      if (existing) {
        return NextResponse.json(
          { ok: false, message: `Berkas ${existing.berkas} sudah ada kembali di database.` },
          { status: 409, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const restored = hydrateFromSnapshot(beforeSnap, null, ctx);
      const saved = await upsertSingleBerkas(restored, { updatedBy: actor });
      restoredBerkas = { ...restored, version: saved.version };

      undoAuditId = await logBerkasAudit({
        berkasId: restoredBerkas.id,
        diubahOleh: actor,
        peran: 'ADMIN',
        aksi: 'TAMBAH',
        sumber: SUMBER_AUDIT_KELOLA,
        berkasLabel: formatBerkasLabel(restoredBerkas),
        namaPemohon: restoredBerkas.nama,
        wilayah: formatWilayahRingkas(
          restoredBerkas.desa,
          restoredBerkas.kecamatanAsli || restoredBerkas.kecamatan
        ),
        posisiBaru: restoredBerkas.posisiAsli,
        statusBaru: restoredBerkas.statusStandar,
        keterangan: `Undo hapus berkas #${entry.id}`,
        detailPerubahan: {
          fields: [],
          ringkasan: buatRingkasanBerkasAudit(restoredBerkas),
          snapshotSebelum: null,
          snapshotSesudah: buatSnapshotAuditBerkas(restoredBerkas),
          isUndo: true,
          undoFromAuditId: entry.id,
        },
      });

      if (config.googleSheet && isTwoWayAutoPushEnabled(config.googleSheet)) {
        sheetSync = await syncUpsertBerkasToSheets(config.googleSheet, restoredBerkas);
        const nextGsCfg = applySheetSyncMeta(
          config.googleSheet,
          sheetSync,
          `Pulihkan ${restoredBerkas.berkas}`
        );
        if (sheetSync.ok && typeof sheetSync.rowExcel === 'number') {
          restoredBerkas = { ...restoredBerkas, rowExcel: sheetSync.rowExcel };
          const resynced = await upsertSingleBerkas(restoredBerkas, { updatedBy: actor });
          restoredBerkas.version = resynced.version;
        }
        await updateSyncRuntimeMeta(
          {
            lastPushText: nextGsCfg.terakhirKirim ?? null,
            lastStatusMessage: nextGsCfg.statusSinkronTerakhir ?? null,
          },
          { ...config, googleSheet: nextGsCfg }
        );
      }

      message = `Berkas ${restoredBerkas.berkas} berhasil dipulihkan kembali.`;
    } else if (entry.aksi === 'TAMBAH') {
      if (!existing) {
        return NextResponse.json(
          { ok: false, message: 'Berkas yang ditambahkan tersebut sudah tidak ada di database.' },
          { status: 409, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      await deleteSingleBerkas(existing.id);

      undoAuditId = await logBerkasAudit({
        berkasId: existing.id,
        diubahOleh: actor,
        peran: 'ADMIN',
        aksi: 'HAPUS',
        sumber: SUMBER_AUDIT_KELOLA,
        berkasLabel: formatBerkasLabel(existing),
        namaPemohon: existing.nama,
        wilayah: formatWilayahRingkas(
          existing.desa,
          existing.kecamatanAsli || existing.kecamatan
        ),
        posisiLama: existing.posisiAsli,
        statusLama: existing.statusStandar,
        keterangan: `Undo tambah berkas #${entry.id}`,
        detailPerubahan: {
          fields: [],
          ringkasan: buatRingkasanBerkasAudit(existing),
          snapshotSebelum: buatSnapshotAuditBerkas(existing),
          snapshotSesudah: null,
          isUndo: true,
          undoFromAuditId: entry.id,
        },
      });

      if (config.googleSheet && isTwoWayAutoPushEnabled(config.googleSheet)) {
        sheetSync = await syncDeleteBerkasFromSheets(config.googleSheet, existing);
        const nextGsCfg = applySheetSyncMeta(
          config.googleSheet,
          sheetSync,
          `Undo Tambah ${existing.berkas}`
        );
        await updateSyncRuntimeMeta(
          {
            lastPushText: nextGsCfg.terakhirKirim ?? null,
            lastStatusMessage: nextGsCfg.statusSinkronTerakhir ?? null,
          },
          { ...config, googleSheet: nextGsCfg }
        );
      }

      message = `Penambahan berkas ${existing.berkas} berhasil dibatalkan (berkas dihapus).`;
    }

    await markAuditEntryUndone(entry.id, {
      undoneAtISO: new Date().toISOString(),
      undoneBy: actor,
      undoAuditId,
    });

    const latestState = await loadServerState({ includeSnapshots: false, bypassCache: true });

    logInfo('admin.perubahan.undone', {
      requestId,
      actor,
      auditId: entry.id,
      aksi: entry.aksi,
      berkasId: entry.berkasId,
      undoAuditId,
      sheetSyncOk: sheetSync.ok,
    });

    return NextResponse.json(
      {
        ok: true,
        message,
        berkas: restoredBerkas,
        undoAuditId,
        sheetSync,
        shellMeta: buildShellMeta(latestState),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/perubahan/[id]/undo',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal membatalkan perubahan (Undo).',
    });
  }
}
