import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { createRequestId, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  loadServerState,
  queryRiwayatPerubahanKelola,
} from '@/lib/server-store';

const isoDateParam = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');

const querySchema = z.object({
  dari: isoDateParam.optional(),
  sampai: isoDateParam.optional(),
  aksi: z.enum(['ALL', 'TAMBAH', 'UBAH', 'HAPUS']).optional().default('ALL'),
  q: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(10).max(200).optional().default(50),
});

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      dari: url.searchParams.get('dari') || undefined,
      sampai: url.searchParams.get('sampai') || undefined,
      aksi: url.searchParams.get('aksi') || undefined,
      q: url.searchParams.get('q') || undefined,
      page: url.searchParams.get('page') || undefined,
      limit: url.searchParams.get('limit') || undefined,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          ok: false,
          message: firstIssue?.message || 'Parameter filter History Perubahan tidak valid.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [result, state] = await Promise.all([
      queryRiwayatPerubahanKelola(parsed.data),
      loadServerState({ includeSnapshots: false }),
    ]);

    return NextResponse.json(
      {
        ok: true,
        ...result,
        shellMeta: buildShellMeta(state),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/perubahan',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat History Perubahan.',
    });
  }
}
