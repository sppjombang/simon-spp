import { NextResponse } from 'next/server';
import { AKUN_PERAN, MAX_SNAPSHOTS } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import {
  bersihkanNilaiExcel,
  evaluasiBerkasDenganAturan,
  normalisasiNamaTeks,
  tanggalHariIniISO,
} from '@/lib/berkas-engine';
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
} from '@/lib/google-sheets-bridge';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  deleteSingleBerkas,
  getSingleBerkasById,
  loadServerState,
  logBerkasAudit,
  updateSyncRuntimeMeta,
  upsertSingleBerkas,
} from '@/lib/server-store';
import { formatWaktuWib } from '@/lib/time-wib';
import {
  berkasIdParamSchema,
  parseJsonWithLimit,
  patchBerkasSchema,
} from '@/lib/validation';
import type { ModeUbahKelola, SheetSyncStatusResult } from '@/types/simon';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const parsedId = berkasIdParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      return NextResponse.json(
        { ok: false, message: 'ID berkas tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const id = parsedId.data;

    const { data: payload } = await parseJsonWithLimit(request, patchBerkasSchema, {
      maxBytes: 128 * 1024,
      invalidMessage: 'Payload pembaruan berkas tidak valid.',
    });

    const { berkas: existing, config } = await getSingleBerkasById(id);
    if (!existing) {
      return NextResponse.json(
        { ok: false, message: 'Berkas tidak ditemukan.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const ctx = {
      tabelPemetaanStatus: config.tabelPemetaanStatus,
      tabelNamaPetugas: config.tabelNamaPetugas,
      petugasDikenal: new Set(config.petugasDikenal),
    };

    let updated = existing;
    if (payload.mode === 'quick_posisi') {
      const posisiBaru = bersihkanNilaiExcel(String(payload.posisiAsli || ''));
      const tglHariIni = tanggalHariIniISO();
      updated = evaluasiBerkasDenganAturan(
        {
          ...existing,
          posisiAsli: posisiBaru,
          tanggalPosisiISO: tglHariIni,
        },
        ctx
      );
    } else if (payload.mode === 'quick_tanggal') {
      updated = evaluasiBerkasDenganAturan(
        {
          ...existing,
          tanggalPosisiISO: String(payload.tanggalPosisiISO || '').trim(),
        },
        ctx
      );
    } else if (payload.mode === 'quick_keterangan') {
      updated = {
        ...existing,
        keterangan: String(payload.keterangan || '').trim(),
      };
    } else {
      const nextNoBerkas = String(payload.noBerkas ?? existing.noBerkas).trim() || existing.noBerkas;
      const nextTahun = String(payload.tahun ?? existing.tahun).trim() || existing.tahun;
      const rawNoBerkasUkur = String(payload.noBerkasUkur ?? existing.noBerkasUkur);
      const nextNoBerkasUkur =
        existing.noBerkasUkur === existing.berkas &&
        rawNoBerkasUkur === existing.noBerkasUkur &&
        (nextNoBerkas !== existing.noBerkas || nextTahun !== existing.tahun)
          ? `${nextNoBerkas}/${nextTahun}`
          : rawNoBerkasUkur;

      updated = evaluasiBerkasDenganAturan(
        {
          ...existing,
          noBerkas: nextNoBerkas,
          tahun: nextTahun,
          noBerkasUkur: nextNoBerkasUkur,
          nonUkur: String(payload.nonUkur ?? existing.nonUkur),
          nama: String(payload.nama ?? existing.nama).trim() || existing.nama,
          desa: String(payload.desa ?? existing.desa),
          kecamatanAsli: String(payload.kecamatanAsli ?? existing.kecamatanAsli),
          permohonan: String(payload.permohonan ?? existing.permohonan),
          namaPU: String(payload.namaPU ?? existing.namaPU),
          tglSPKISO: String(payload.tglSPKISO ?? existing.tglSPKISO),
          tglSetorPUISO: String(payload.tglSetorPUISO ?? existing.tglSetorPUISO),
          namaPG: String(payload.namaPG ?? existing.namaPG),
          korsubTematikISO: String(payload.korsubTematikISO ?? existing.korsubTematikISO),
          korsubSurveiISO: String(payload.korsubSurveiISO ?? existing.korsubSurveiISO),
          kasiISO: String(payload.kasiISO ?? existing.kasiISO),
          posisiAsli: String(payload.posisiAsli ?? existing.posisiAsli),
          tanggalPosisiISO: String(payload.tanggalPosisiISO ?? existing.tanggalPosisiISO ?? ''),
          keterangan: String(payload.keterangan ?? existing.keterangan),
        },
        ctx
      );
    }

    const nextPetugasDikenal = [...config.petugasDikenal];
    let petugasDikenalBerubah = false;
    if (
      updated.statusStandar === 'Diproses SPP' &&
      updated.petugas !== '-' &&
      !nextPetugasDikenal.includes(updated.petugas)
    ) {
      nextPetugasDikenal.push(normalisasiNamaTeks(updated.petugas));
      petugasDikenalBerubah = true;
    }

    const actor = auth.session.user?.username || 'admin';
    const nextConfigBase = petugasDikenalBerubah
      ? { ...config, petugasDikenal: nextPetugasDikenal }
      : config;

    const saveRes = await upsertSingleBerkas(updated, {
      updateConfig: petugasDikenalBerubah ? nextConfigBase : undefined,
      updatedBy: actor,
      expectedVersion: payload.expectedVersion,
    });

    if (saveRes.conflict) {
      return NextResponse.json(
        {
          ok: false,
          message:
            'Berkas ini baru saja diperbarui oleh sesi lain atau sinkronisasi Google Sheets. Muat ulang data lalu coba lagi.',
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const diffFields = hitungDiffBerkas(existing, updated);
    const modeUbah: ModeUbahKelola = payload.mode || 'edit_berkas';
    if (diffFields.length > 0) {
      await logBerkasAudit({
        berkasId: updated.id,
        diubahOleh: actor,
        peran: 'ADMIN',
        aksi: 'UBAH',
        sumber: SUMBER_AUDIT_KELOLA,
        berkasLabel: formatBerkasLabel(updated),
        namaPemohon: updated.nama,
        wilayah: formatWilayahRingkas(
          updated.desa,
          updated.kecamatanAsli || updated.kecamatan
        ),
        posisiLama: existing.posisiAsli,
        posisiBaru: updated.posisiAsli,
        statusLama: existing.statusStandar,
        statusBaru: updated.statusStandar,
        keterangan: modeUbah,
        detailPerubahan: {
          mode: modeUbah,
          fields: diffFields,
          snapshotSebelum: buatSnapshotAuditBerkas(existing),
          snapshotSesudah: buatSnapshotAuditBerkas(updated),
        },
      });
    }

    let sheetSync: SheetSyncStatusResult = { attempted: false, ok: true };
    let finalUpdated = { ...updated, version: saveRes.version };
    if (config.googleSheet && isTwoWayAutoPushEnabled(config.googleSheet)) {
      let fields: string[] | undefined;
      if (payload.mode === 'quick_posisi') {
        fields = ['posisiAsli', 'tanggalPosisiISO'];
      } else if (payload.mode === 'quick_tanggal') {
        fields = ['tanggalPosisiISO'];
      } else if (payload.mode === 'quick_keterangan') {
        fields = ['keterangan'];
      } else {
        const changedFields: string[] = [];
        const cekBeda = (field: string, lama: unknown, baru: unknown) => {
          if (String(lama ?? '') !== String(baru ?? '')) {
            changedFields.push(field);
          }
        };
        const kecLama =
          existing.kecamatanAsli || (existing.kecamatan === '-' ? '' : existing.kecamatan) || '';
        const kecBaru =
          updated.kecamatanAsli || (updated.kecamatan === '-' ? '' : updated.kecamatan) || '';
        const permLama = existing.permohonan === '-' ? '' : existing.permohonan || '';
        const permBaru = updated.permohonan === '-' ? '' : updated.permohonan || '';

        cekBeda('noBerkas', existing.noBerkas, updated.noBerkas);
        cekBeda('tahun', existing.tahun, updated.tahun);
        cekBeda('noBerkasUkur', existing.noBerkasUkur, updated.noBerkasUkur);
        cekBeda('nonUkur', existing.nonUkur, updated.nonUkur);
        cekBeda('nama', existing.nama, updated.nama);
        cekBeda('desa', existing.desa, updated.desa);
        cekBeda('kecamatan', kecLama, kecBaru);
        cekBeda('permohonan', permLama, permBaru);
        cekBeda('namaPU', existing.namaPU, updated.namaPU);
        cekBeda('tglSPKISO', existing.tglSPKISO, updated.tglSPKISO);
        cekBeda('tglSetorPUISO', existing.tglSetorPUISO, updated.tglSetorPUISO);
        cekBeda('namaPG', existing.namaPG, updated.namaPG);
        cekBeda('korsubTematikISO', existing.korsubTematikISO, updated.korsubTematikISO);
        cekBeda('korsubSurveiISO', existing.korsubSurveiISO, updated.korsubSurveiISO);
        cekBeda('kasiISO', existing.kasiISO, updated.kasiISO);
        cekBeda('posisiAsli', existing.posisiAsli, updated.posisiAsli);
        cekBeda('tanggalPosisiISO', existing.tanggalPosisiISO ?? '', updated.tanggalPosisiISO ?? '');
        cekBeda('keterangan', existing.keterangan, updated.keterangan);
        fields = changedFields;
      }

      if (!fields || fields.length > 0) {
        sheetSync = await syncUpdateBerkasToSheets(config.googleSheet, finalUpdated, {
          prevBerkas: existing.berkas,
          prevNoBerkas: existing.noBerkas,
          prevTahun: existing.tahun,
          prevNoBerkasUkur: existing.noBerkasUkur,
          prevNonUkur: existing.nonUkur,
          prevNama: existing.nama,
          fields,
        });
        const nextGsCfg = applySheetSyncMeta(
          config.googleSheet,
          sheetSync,
          `Edit ${finalUpdated.berkas}`
        );
        const nextSyncedConfig = {
          ...nextConfigBase,
          googleSheet: nextGsCfg,
        };
        const rowExcelBerubah =
          sheetSync.ok &&
          sheetSync.action === 'updated' &&
          typeof sheetSync.rowExcel === 'number' &&
          sheetSync.rowExcel !== finalUpdated.rowExcel;
        if (rowExcelBerubah) {
          finalUpdated = { ...finalUpdated, rowExcel: sheetSync.rowExcel };
          const resynced = await upsertSingleBerkas(finalUpdated, { updatedBy: actor });
          finalUpdated.version = resynced.version;
        }
        await updateSyncRuntimeMeta(
          {
            lastPushText: nextGsCfg.terakhirKirim ?? null,
            lastStatusMessage: nextGsCfg.statusSinkronTerakhir ?? null,
          },
          nextSyncedConfig
        );
      }
    }

    logInfo('admin.berkas.updated', {
      requestId,
      actor,
      id: finalUpdated.id,
      berkas: finalUpdated.berkas,
      mode: payload.mode || 'full',
      sheetSyncOk: sheetSync.ok,
    });

    return NextResponse.json(
      { ok: true, berkas: finalUpdated, sheetSync },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/berkas/[id]',
      method: 'PATCH',
      requestId,
      fallbackMessage: 'Gagal memperbarui berkas.',
    });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: rawId } = await context.params;
    const parsedId = berkasIdParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      return NextResponse.json(
        { ok: false, message: 'ID berkas tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const id = parsedId.data;

    const state = await loadServerState({ includeSnapshots: false, bypassCache: true });
    const target = state.daftarBerkas.find((b) => b.id === id);
    if (!target) {
      return NextResponse.json(
        { ok: false, message: 'Berkas tidak ditemukan.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const waktu = formatWaktuWib(new Date());
    const idBaru = `v-${Date.now()}`;
    const newSnapshot = {
      id: idBaru,
      waktu,
      namaFile: `Cadangan Sebelum Hapus (${target.berkas})`,
      pengunggah: `${AKUN_PERAN.ADMIN.nama} (Admin)`,
      jumlahValid: state.daftarBerkas.length,
      daftarBerkasSnapshot: state.daftarBerkas,
    };

    const actor = auth.session.user?.username || 'admin';
    await Promise.all([
      deleteSingleBerkas(id, { newSnapshot, maxSnapshots: MAX_SNAPSHOTS }),
      logBerkasAudit({
        berkasId: target.id,
        diubahOleh: actor,
        peran: 'ADMIN',
        aksi: 'HAPUS',
        sumber: SUMBER_AUDIT_KELOLA,
        berkasLabel: formatBerkasLabel(target),
        namaPemohon: target.nama,
        wilayah: formatWilayahRingkas(
          target.desa,
          target.kecamatanAsli || target.kecamatan
        ),
        posisiLama: target.posisiAsli,
        statusLama: target.statusStandar,
        keterangan: `Hapus berkas (${target.berkas})`,
        detailPerubahan: {
          fields: [],
          ringkasan: buatRingkasanBerkasAudit(target),
          snapshotSebelum: buatSnapshotAuditBerkas(target),
          snapshotSesudah: null,
        },
      }),
    ]);

    let sheetSync: SheetSyncStatusResult = { attempted: false, ok: true };
    if (state.config.googleSheet && isTwoWayAutoPushEnabled(state.config.googleSheet)) {
      sheetSync = await syncDeleteBerkasFromSheets(state.config.googleSheet, target);
      const nextGsCfg = applySheetSyncMeta(
        state.config.googleSheet,
        sheetSync,
        `Hapus ${target.berkas}`
      );
      await updateSyncRuntimeMeta(
        {
          lastPushText: nextGsCfg.terakhirKirim ?? null,
          lastStatusMessage: nextGsCfg.statusSinkronTerakhir ?? null,
        },
        { ...state.config, googleSheet: nextGsCfg }
      );
    }

    logInfo('admin.berkas.deleted', {
      requestId,
      actor,
      id,
      berkas: target.berkas,
      sheetSyncOk: sheetSync.ok,
    });

    return NextResponse.json(
      {
        ok: true,
        deletedId: id,
        versiUnggahanAktif: state.config.versiUnggahanAktif,
        sheetSync,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/berkas/[id]',
      method: 'DELETE',
      requestId,
      fallbackMessage: 'Gagal menghapus berkas.',
    });
  }
}
