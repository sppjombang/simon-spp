import { NextResponse } from 'next/server';
import { createRequestId, safeApiError } from '@/lib/logger';
import { getSingleBerkasById, maskBerkasForPublic } from '@/lib/server-store';
import { migrasiTampilanKolomUser } from '@/lib/storage';
import { berkasIdParamSchema } from '@/lib/validation';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = createRequestId();
  try {
    const { id: rawId } = await context.params;
    const parsedId = berkasIdParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      return NextResponse.json(
        { ok: false, message: 'ID berkas tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { berkas: found, config } = await getSingleBerkasById(parsedId.data);
    if (!found) {
      return NextResponse.json(
        { ok: false, message: 'Berkas tidak ditemukan.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const tampilanKolom = migrasiTampilanKolomUser(
      config.tampilanKolomUser,
      config.izinKeterangan?.USER !== false
    );
    const bolehLihatKet = tampilanKolom.keterangan === true;
    const [masked] = maskBerkasForPublic([found], bolehLihatKet);

    return NextResponse.json(
      {
        ok: true,
        berkas: masked,
        bolehLihatKet,
        tampilanKolom,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/pantau/[id]',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat rincian berkas.',
    });
  }
}
