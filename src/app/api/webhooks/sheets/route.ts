import { NextResponse } from 'next/server';
import {
  evaluasiBerkasDenganAturan,
  normalisasiNamaTeks,
} from '@/lib/berkas-engine';
import { formatWaktuWib } from '@/lib/google-sheets-bridge';
import {
  loadServerState,
  logBerkasAudit,
  upsertSingleBerkas,
} from '@/lib/server-store';

async function safeEqualToken(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

function normKey(v: unknown): string {
  return String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

function parseNoDanTahun(rec: Record<string, unknown>): {
  noBerkas: string;
  tahun: string;
} {
  let noBerkas = String(rec.noBerkas || '').trim();
  let tahun = String(rec.tahun || '').trim();

  if (noBerkas.includes('/')) {
    const parts = noBerkas.split('/');
    noBerkas = parts[0].trim();
    if (!tahun) tahun = parts.slice(1).join('/').trim();
  }

  const combined =
    String(rec.berkas || '').trim() ||
    String(rec.noBerkasUkur || '').trim() ||
    String(rec.nonUkur || '').trim();

  if ((!noBerkas || !tahun) && combined) {
    if (combined.includes('/')) {
      const parts = combined.split('/');
      if (!noBerkas) noBerkas = parts[0].trim();
      if (!tahun) tahun = parts.slice(1).join('/').trim();
    } else if (!noBerkas) {
      noBerkas = combined;
    }
  }

  if (!tahun) tahun = String(new Date().getFullYear());
  return { noBerkas, tahun };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      token?: string;
      action?: string;
      rowExcel?: number;
      record?: Record<string, unknown>;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, message: 'Payload webhook tidak valid.' },
        { status: 400 }
      );
    }

    const state = await loadServerState({ includeSnapshots: false });
    const expectedToken = state.config.googleSheet?.bridgeToken || '';
    const incomingToken = typeof body.token === 'string' ? body.token.trim() : '';

    if (
      !expectedToken ||
      !incomingToken ||
      !(await safeEqualToken(incomingToken, expectedToken))
    ) {
      return NextResponse.json(
        { ok: false, message: 'Token webhook tidak valid.' },
        { status: 401 }
      );
    }

    if (body.action !== 'upsert_row' || !body.record || typeof body.record !== 'object') {
      return NextResponse.json(
        { ok: false, message: 'Aksi webhook tidak didukung.' },
        { status: 400 }
      );
    }

    const rec = body.record;
    const { noBerkas, tahun } = parseNoDanTahun(rec);
    const nama = String(rec.nama || '').trim();
    if (!noBerkas || !nama) {
      return NextResponse.json(
        { ok: false, message: 'Nomor berkas dan nama pemohon wajib terisi.' },
        { status: 400 }
      );
    }

    const targetBerkasKey = normKey(`${noBerkas}/${tahun}`);
    const targetUkurKey = normKey(rec.noBerkasUkur);
    const targetTahunKey = normKey(tahun);
    const rowExcel =
      typeof body.rowExcel === 'number' && Number.isFinite(body.rowExcel)
        ? body.rowExcel
        : typeof rec.rowExcel === 'number' && Number.isFinite(rec.rowExcel)
        ? rec.rowExcel
        : undefined;

    const cocokRekord = (b: {
      berkas: string;
      noBerkasUkur: string;
      nonUkur: string;
      tahun: string;
    }) =>
      normKey(b.berkas) === targetBerkasKey ||
      normKey(b.noBerkasUkur) === targetBerkasKey ||
      normKey(b.nonUkur) === targetBerkasKey ||
      Boolean(
        targetUkurKey &&
          normKey(b.tahun) === targetTahunKey &&
          normKey(b.noBerkasUkur) === targetUkurKey
      );

    let matchIdx = -1;
    if (rowExcel !== undefined) {
      matchIdx = state.daftarBerkas.findIndex(
        (b) => b.rowExcel === rowExcel && cocokRekord(b)
      );
    }
    if (matchIdx === -1) {
      matchIdx = state.daftarBerkas.findIndex((b) => cocokRekord(b));
    }

    const ctx = {
      tabelPemetaanStatus: state.config.tabelPemetaanStatus,
      tabelNamaPetugas: state.config.tabelNamaPetugas,
      petugasDikenal: new Set(state.config.petugasDikenal),
    };

    const safeRowKey = rowExcel !== undefined ? String(rowExcel) : 'row';
    const safeNoKey = normKey(noBerkas).replace(/[^A-Z0-9_-]/g, '') || '0';
    const safeThnKey = normKey(tahun).replace(/[^A-Z0-9_-]/g, '') || '0';
    const deterministicId = `gs-${safeRowKey}-${safeNoKey}-${safeThnKey}`.slice(0, 120);

    const existing = matchIdx !== -1 ? state.daftarBerkas[matchIdx] : null;
    const evaluated = evaluasiBerkasDenganAturan(
      {
        ...(existing || {
          id: deterministicId,
          alihmediaSU: '',
          catatanTahunJanggal: '',
          catatanTanggalJanggal: '',
          berkasGanda: false,
          catatanGanda: '',
          tidakDiUnggahanTerakhir: false,
        }),
        ...(rowExcel !== undefined ? { rowExcel } : {}),
        noBerkas,
        tahun,
        noBerkasUkur: String(rec.noBerkasUkur ?? existing?.noBerkasUkur ?? ''),
        nonUkur: String(rec.nonUkur ?? existing?.nonUkur ?? ''),
        nama,
        desa: String(rec.desa ?? existing?.desa ?? ''),
        kecamatanAsli: String(rec.kecamatan ?? existing?.kecamatanAsli ?? ''),
        permohonan: String(rec.permohonan ?? existing?.permohonan ?? ''),
        namaPU: String(rec.namaPU ?? existing?.namaPU ?? ''),
        tglSPKISO: String(rec.tglSPKISO ?? existing?.tglSPKISO ?? ''),
        tglSetorPUISO: String(rec.tglSetorPUISO ?? existing?.tglSetorPUISO ?? ''),
        namaPG: String(rec.namaPG ?? existing?.namaPG ?? ''),
        korsubTematikISO: String(
          rec.korsubTematikISO ?? existing?.korsubTematikISO ?? ''
        ),
        korsubSurveiISO: String(rec.korsubSurveiISO ?? existing?.korsubSurveiISO ?? ''),
        kasiISO: String(rec.kasiISO ?? existing?.kasiISO ?? ''),
        posisiAsli: String(rec.posisiAsli ?? existing?.posisiAsli ?? ''),
        tanggalPosisiISO: String(rec.tanggalPosisiISO ?? existing?.tanggalPosisiISO ?? ''),
        keterangan: String(rec.keterangan ?? existing?.keterangan ?? ''),
      },
      ctx
    );

    const nextPetugasDikenal = [...state.config.petugasDikenal];
    if (
      evaluated.statusStandar === 'Diproses SPP' &&
      evaluated.petugas !== '-' &&
      !nextPetugasDikenal.includes(evaluated.petugas)
    ) {
      nextPetugasDikenal.push(normalisasiNamaTeks(evaluated.petugas));
    }

    const nextList =
      matchIdx !== -1
        ? state.daftarBerkas.map((b, i) => (i === matchIdx ? evaluated : b))
        : [evaluated, ...state.daftarBerkas];

    const waktu = formatWaktuWib(new Date());
    const nextConfig = {
      ...state.config,
      petugasDikenal: nextPetugasDikenal,
      ...(state.config.googleSheet
        ? {
            googleSheet: {
              ...state.config.googleSheet,
              terakhirTarik: waktu,
              statusSinkronTerakhir: `Webhook Sheets: ${evaluated.berkas} ${
                matchIdx !== -1 ? 'diperbarui' : 'ditambahkan'
              } (${waktu})`,
            },
          }
        : {}),
    };

    await Promise.all([
      upsertSingleBerkas(evaluated, {
        config: nextConfig,
        daftarBerkas: nextList,
        riwayatUnggahan: state.riwayatUnggahan,
      }),
      logBerkasAudit({
        berkasId: evaluated.id,
        diubahOleh: 'google-sheets-webhook',
        peran: 'SYSTEM',
        posisiLama: existing?.posisiAsli ?? null,
        posisiBaru: evaluated.posisiAsli,
        statusLama: existing?.statusStandar ?? null,
        statusBaru: evaluated.statusStandar,
        keterangan:
          matchIdx !== -1
            ? 'Sinkron edit dari Google Sheets'
            : 'Sinkron baris baru dari Google Sheets',
      }),
    ]);

    return NextResponse.json(
      {
        ok: true,
        action: matchIdx !== -1 ? 'updated' : 'inserted',
        id: evaluated.id,
        berkas: evaluated.berkas,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error ? err.message : 'Gagal memproses webhook Google Sheets.',
      },
      { status: 500 }
    );
  }
}
