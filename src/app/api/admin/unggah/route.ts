import { NextResponse } from 'next/server';
import { AKUN_PERAN, MAX_SNAPSHOTS } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import { evaluasiSemuaBerkas, normalisasiNamaTeks } from '@/lib/berkas-engine';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  listRiwayatMetadata,
  logBerkasAudit,
  replaceAllBerkasTransactional,
} from '@/lib/server-store';
import { formatWaktuWib } from '@/lib/time-wib';
import { parseJsonWithLimit, unggahBodySchema } from '@/lib/validation';
import type {
  AnomaliJanggalTemuan,
  BerkasRecord,
  DuplikatTemuan,
  LaporanTemuanSync,
  ModeImpor,
} from '@/types/simon';

export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, unggahBodySchema, {
      maxBytes: 12 * 1024 * 1024,
      invalidMessage: 'Data berkas unggahan tidak valid atau kosong.',
    });

    const riwayatData = await listRiwayatMetadata();
    const config = riwayatData.config;
    const modeImpor: ModeImpor = body.modeImpor === 'GABUNG' ? 'GABUNG' : 'GANTI_PENUH';
    const namaFile = String(body.namaFile || 'Impor Excel').trim().slice(0, 240);

    const ctx = {
      tabelPemetaanStatus: config.tabelPemetaanStatus,
      tabelNamaPetugas: config.tabelNamaPetugas,
      petugasDikenal: new Set(config.petugasDikenal),
    };

    const evaluated = evaluasiSemuaBerkas(
      structuredClone(body.daftarBerkas as unknown as BerkasRecord[]),
      ctx
    );
    const setDikenal =
      modeImpor === 'GANTI_PENUH'
        ? new Set<string>()
        : new Set<string>(config.petugasDikenal);

    evaluated.forEach((b) => {
      if (b.statusStandar === 'Diproses SPP') {
        if (b.petugas && b.petugas !== '-') setDikenal.add(normalisasiNamaTeks(b.petugas));
        if (b.posisiAsli) setDikenal.add(normalisasiNamaTeks(b.posisiAsli));
      }
    });

    const nextDikenal = Array.from(setDikenal);
    const sekarang = new Date();
    const waktu = formatWaktuWib(sekarang);
    const idBaru = `v-${Date.now()}`;
    const labelSnapshot =
      modeImpor === 'GANTI_PENUH' ? `${namaFile} (Ganti Penuh)` : `${namaFile} (Gabung)`;

    const newSnapshot = {
      id: idBaru,
      waktu,
      namaFile: labelSnapshot,
      pengunggah: `${AKUN_PERAN.ADMIN.nama} (Admin)`,
      jumlahValid: evaluated.length,
      daftarBerkasSnapshot: evaluated,
    };

    const temuan = body.ringkasanTemuan;
    const laporanSyncTerakhir: LaporanTemuanSync | undefined = temuan
      ? {
          id: idBaru,
          waktuISO: sekarang.toISOString(),
          waktuTeks: waktu,
          sumber: 'IMPOR_EXCEL',
          namaFile,
          jumlahValid: evaluated.length,
          barisKosongDilewati: Number(temuan.barisKosongDilewati) || 0,
          barisErrorDilewati: Number(temuan.barisErrorDilewati) || 0,
          berkasHilangCount: Number(temuan.berkasHilangCount) || 0,
          totalDuplikat: Array.isArray(temuan.daftarDuplikat)
            ? temuan.daftarDuplikat.length
            : 0,
          totalAnomaliJanggal: Array.isArray(temuan.daftarAnomaliJanggal)
            ? temuan.daftarAnomaliJanggal.length
            : 0,
          totalNamaBaru: Array.isArray(temuan.namaBaruList)
            ? temuan.namaBaruList.length
            : 0,
          daftarDuplikat: Array.isArray(temuan.daftarDuplikat)
            ? (temuan.daftarDuplikat.slice(0, 200) as DuplikatTemuan[])
            : [],
          daftarAnomaliJanggal: Array.isArray(temuan.daftarAnomaliJanggal)
            ? (temuan.daftarAnomaliJanggal.slice(0, 250) as AnomaliJanggalTemuan[])
            : [],
          namaBaruList: Array.isArray(temuan.namaBaruList)
            ? temuan.namaBaruList.slice(0, 100)
            : [],
          sudahDitinjau: true,
        }
      : config.laporanSyncTerakhir;

    const nextConfig = {
      ...config,
      petugasDikenal: nextDikenal,
      versiUnggahanAktif: idBaru,
      ...(laporanSyncTerakhir ? { laporanSyncTerakhir } : {}),
    };

    const actor = auth.session.user?.username || 'admin';
    await replaceAllBerkasTransactional({
      config: nextConfig,
      daftarBerkas: evaluated,
      updatedBy: actor,
      newSnapshot,
      maxSnapshots: MAX_SNAPSHOTS,
    });

    await logBerkasAudit({
      berkasId: 'IMPOR_EXCEL',
      diubahOleh: actor,
      peran: 'ADMIN',
      keterangan: `Impor ${namaFile} (${modeImpor}, ${evaluated.length} berkas, versi ${idBaru})`,
    });
    logInfo('admin.unggah.applied', {
      requestId,
      actor,
      modeImpor,
      versiId: idBaru,
      jumlah: evaluated.length,
    });

    const nextState = {
      config: nextConfig,
      daftarBerkas: evaluated,
      riwayatUnggahan: [
        { ...newSnapshot, punyaSnapshot: true, daftarBerkasSnapshot: [] },
        ...riwayatData.riwayatUnggahan,
      ].slice(0, MAX_SNAPSHOTS),
    };

    return NextResponse.json(
      {
        ok: true,
        jumlah: evaluated.length,
        versiUnggahanAktif: idBaru,
        shellMeta: buildShellMeta(nextState),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal menerapkan unggahan.',
    });
  }
}
