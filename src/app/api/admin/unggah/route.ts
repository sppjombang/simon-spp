import { NextResponse } from 'next/server';
import { AKUN_PERAN, BULAN_ID, MAX_SNAPSHOTS } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import { evaluasiSemuaBerkas, normalisasiNamaTeks } from '@/lib/berkas-engine';
import { buildShellMeta, loadServerState, saveServerState } from '@/lib/server-store';
import type {
  AnomaliJanggalTemuan,
  BerkasRecord,
  DuplikatTemuan,
  LaporanTemuanSync,
  ModeImpor,
} from '@/types/simon';

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      namaFile?: string;
      modeImpor?: ModeImpor;
      daftarBerkas?: BerkasRecord[];
      ringkasanTemuan?: {
        barisKosongDilewati?: number;
        barisErrorDilewati?: number;
        berkasHilangCount?: number;
        daftarDuplikat?: DuplikatTemuan[];
        daftarAnomaliJanggal?: AnomaliJanggalTemuan[];
        namaBaruList?: [string, number][];
      };
    };

    if (!body || !Array.isArray(body.daftarBerkas) || body.daftarBerkas.length === 0) {
      return NextResponse.json(
        { ok: false, message: 'Data berkas unggahan tidak valid atau kosong.' },
        { status: 400 }
      );
    }

    const state = await loadServerState();
    const modeImpor: ModeImpor = body.modeImpor === 'GABUNG' ? 'GABUNG' : 'GANTI_PENUH';
    const namaFile = String(body.namaFile || 'Impor Excel').trim();

    const ctx = {
      tabelPemetaanStatus: state.config.tabelPemetaanStatus,
      tabelNamaPetugas: state.config.tabelNamaPetugas,
      petugasDikenal: new Set(state.config.petugasDikenal),
    };

    const evaluated = evaluasiSemuaBerkas(structuredClone(body.daftarBerkas), ctx);
    const setDikenal =
      modeImpor === 'GANTI_PENUH'
        ? new Set<string>()
        : new Set<string>(state.config.petugasDikenal);

    evaluated.forEach((b) => {
      if (b.statusStandar === 'Diproses SPP') {
        if (b.petugas && b.petugas !== '-') setDikenal.add(normalisasiNamaTeks(b.petugas));
        if (b.posisiAsli) setDikenal.add(normalisasiNamaTeks(b.posisiAsli));
      }
    });

    const nextDikenal = Array.from(setDikenal);
    const sekarang = new Date();
    const waktu = `${String(sekarang.getDate()).padStart(2, '0')} ${
      BULAN_ID[sekarang.getMonth()]
    } ${sekarang.getFullYear()}, ${String(sekarang.getHours()).padStart(2, '0')}:${String(
      sekarang.getMinutes()
    ).padStart(2, '0')} WIB`;
    const idBaru = `v-${Date.now()}`;
    const labelSnapshot =
      modeImpor === 'GANTI_PENUH' ? `${namaFile} (Ganti Penuh)` : `${namaFile} (Gabung)`;

    const nextRiwayat = [
      {
        id: idBaru,
        waktu,
        namaFile: labelSnapshot,
        pengunggah: `${AKUN_PERAN.ADMIN.nama} (Admin)`,
        jumlahValid: evaluated.length,
        daftarBerkasSnapshot: structuredClone(evaluated),
      },
      ...state.riwayatUnggahan,
    ].slice(0, MAX_SNAPSHOTS);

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
            ? temuan.daftarDuplikat.slice(0, 200)
            : [],
          daftarAnomaliJanggal: Array.isArray(temuan.daftarAnomaliJanggal)
            ? temuan.daftarAnomaliJanggal.slice(0, 250)
            : [],
          namaBaruList: Array.isArray(temuan.namaBaruList)
            ? temuan.namaBaruList.slice(0, 100)
            : [],
          sudahDitinjau: true,
        }
      : state.config.laporanSyncTerakhir;

    const nextState = {
      config: {
        ...state.config,
        petugasDikenal: nextDikenal,
        versiUnggahanAktif: idBaru,
        ...(laporanSyncTerakhir ? { laporanSyncTerakhir } : {}),
      },
      daftarBerkas: evaluated,
      riwayatUnggahan: nextRiwayat,
    };
    await saveServerState(nextState);

    return NextResponse.json({
      ok: true,
      jumlah: evaluated.length,
      versiUnggahanAktif: idBaru,
      shellMeta: buildShellMeta(nextState),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : 'Gagal menerapkan unggahan.' },
      { status: 500 }
    );
  }
}
