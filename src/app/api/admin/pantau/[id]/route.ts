import { NextResponse } from 'next/server';
import { DEFAULT_TAMPILAN_KOLOM_USER } from '@/data/constants';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, safeApiError } from '@/lib/logger';
import { getSingleBerkasById } from '@/lib/server-store';
import { berkasIdParamSchema } from '@/lib/validation';

export async function GET(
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

    const { berkas: found } = await getSingleBerkasById(parsedId.data);
    if (!found) {
      return NextResponse.json(
        { ok: false, message: 'Berkas tidak ditemukan.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        berkas: found,
        bolehLihatKet: true,
        tampilanKolom: DEFAULT_TAMPILAN_KOLOM_USER,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/pantau/[id]',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat rincian berkas Admin.',
    });
  }
}
