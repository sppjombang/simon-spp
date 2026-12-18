import { NextResponse } from 'next/server';
import { AKUN_PERAN, BULAN_ID, MAX_SNAPSHOTS } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import {
  bersihkanNilaiExcel,
  evaluasiBerkasDenganAturan,
  normalisasiNamaTeks,
  tanggalHariIniISO,
} from '@/lib/berkas-engine';
import {
  applySheetSyncMeta,
  isTwoWayAutoPushEnabled,
  syncDeleteBerkasFromSheets,
  syncUpdateBerkasToSheets,
} from '@/lib/google-sheets-bridge';
import {
  deleteSingleBerkas,
  loadServerState,
  logBerkasAudit,
  saveConfigOnly,
  upsertSingleBerkas,
} from '@/lib/server-store';
import type { SheetSyncStatusResult } from '@/types/simon';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const payload = (await request.json()) as Record<string, unknown>;
    const state = await loadServerState({ includeSnapshots: false });
    const idx = state.daftarBerkas.findIndex((b) => b.id === id);
    if (idx === -1) {
      return NextResponse.json(
        { ok: false, message: 'Berkas tidak ditemukan.' },
        { status: 404 }
      );
    }

    const existing = state.daftarBerkas[idx];
    const ctx = {
      tabelPemetaanStatus: state.config.tabelPemetaanStatus,
      tabelNamaPetugas: state.config.tabelNamaPetugas,
      petugasDikenal: new Set(state.config.petugasDikenal),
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
      const nextNoBerkas = String(payload.noBerkas ?? existing.noBerkas);
      const nextTahun = String(payload.tahun ?? existing.tahun);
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
          nama: String(payload.nama ?? existing.nama),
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

    const nextPetugasDikenal = [...state.config.petugasDikenal];
    let petugasDikenalBerubah = false;
    if (
      updated.statusStandar === 'Diproses SPP' &&
      updated.petugas !== '-' &&
      !nextPetugasDikenal.includes(updated.petugas)
    ) {
      nextPetugasDikenal.push(normalisasiNamaTeks(updated.petugas));
      petugasDikenalBerubah = true;
    }

    const nextConfigBase = petugasDikenalBerubah
      ? { ...state.config, petugasDikenal: nextPetugasDikenal }
      : state.config;
    const nextList = state.daftarBerkas.map((b, i) => (i === idx ? updated : b));

    await Promise.all([
      upsertSingleBerkas(
        updated,
        {
          config: nextConfigBase,
          daftarBerkas: nextList,
          riwayatUnggahan: state.riwayatUnggahan,
        },
        { updateConfig: petugasDikenalBerubah }
      ),
      logBerkasAudit({
        berkasId: updated.id,
        diubahOleh: auth.session.user?.username || 'admin',
        peran: 'ADMIN',
        posisiLama: existing.posisiAsli,
        posisiBaru: updated.posisiAsli,
        statusLama: existing.statusStandar,
        statusBaru: updated.statusStandar,
        keterangan: String(payload.mode || 'edit_berkas'),
      }),
    ]);

    let sheetSync: SheetSyncStatusResult = { attempted: false, ok: true };
    let finalUpdated = updated;
    if (state.config.googleSheet && isTwoWayAutoPushEnabled(state.config.googleSheet)) {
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
        sheetSync = await syncUpdateBerkasToSheets(state.config.googleSheet, updated, {
          prevBerkas: existing.berkas,
          prevNoBerkas: existing.noBerkas,
          prevTahun: existing.tahun,
          prevNoBerkasUkur: existing.noBerkasUkur,
          prevNonUkur: existing.nonUkur,
          prevNama: existing.nama,
          fields,
        });
        const nextGsCfg = applySheetSyncMeta(
          state.config.googleSheet,
          sheetSync,
          `Edit ${updated.berkas}`
        );
        const nextSyncedConfig = {
          ...nextConfigBase,
          googleSheet: nextGsCfg,
        };
        const rowExcelBerubah =
          sheetSync.ok &&
          sheetSync.action === 'updated' &&
          typeof sheetSync.rowExcel === 'number' &&
          sheetSync.rowExcel !== updated.rowExcel;
        if (rowExcelBerubah) {
          finalUpdated = { ...updated, rowExcel: sheetSync.rowExcel };
          const syncedList = nextList.map((b, i) => (i === idx ? finalUpdated : b));
          await upsertSingleBerkas(finalUpdated, {
            config: nextSyncedConfig,
            daftarBerkas: syncedList,
            riwayatUnggahan: state.riwayatUnggahan,
          });
        } else {
          await saveConfigOnly(nextSyncedConfig);
        }
      }
    }

    return NextResponse.json({ ok: true, berkas: finalUpdated, sheetSync });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : 'Gagal memperbarui berkas.' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const state = await loadServerState({ includeSnapshots: false });
  const target = state.daftarBerkas.find((b) => b.id === id);
  if (!target) {
    return NextResponse.json(
      { ok: false, message: 'Berkas tidak ditemukan.' },
      { status: 404 }
    );
  }

  const sekarang = new Date();
  const waktu = `${String(sekarang.getDate()).padStart(2, '0')} ${
    BULAN_ID[sekarang.getMonth()]
  } ${sekarang.getFullYear()}, ${String(sekarang.getHours()).padStart(2, '0')}:${String(
    sekarang.getMinutes()
  ).padStart(2, '0')} WIB`;
  const idBaru = `v-${Date.now()}`;
  const newSnapshot = {
    id: idBaru,
    waktu,
    namaFile: `Cadangan Sebelum Hapus (${target.berkas})`,
    pengunggah: `${AKUN_PERAN.ADMIN.nama} (Admin)`,
    jumlahValid: state.daftarBerkas.length,
    daftarBerkasSnapshot: structuredClone(state.daftarBerkas),
  };
  const combinedRiwayat = [newSnapshot, ...state.riwayatUnggahan];
  const nextRiwayat = combinedRiwayat.slice(0, MAX_SNAPSHOTS);
  const prunedSnapshotIds = combinedRiwayat.slice(MAX_SNAPSHOTS).map((s) => s.id);

  const nextList = state.daftarBerkas.filter((b) => b.id !== id);
  await Promise.all([
    deleteSingleBerkas(
      id,
      {
        config: state.config,
        daftarBerkas: nextList,
        riwayatUnggahan: nextRiwayat,
      },
      { newSnapshot, prunedSnapshotIds }
    ),
    logBerkasAudit({
      berkasId: target.id,
      diubahOleh: auth.session.user?.username || 'admin',
      peran: 'ADMIN',
      posisiLama: target.posisiAsli,
      statusLama: target.statusStandar,
      keterangan: 'Hapus berkas',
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
    await saveConfigOnly({
      ...state.config,
      googleSheet: nextGsCfg,
    });
  }

  return NextResponse.json({
    ok: true,
    deletedId: id,
    versiUnggahanAktif: state.config.versiUnggahanAktif,
    sheetSync,
  });
}
