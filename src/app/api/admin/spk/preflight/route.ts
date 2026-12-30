import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import {
  checkSpkTargetInSheets,
  formatWaktuWib,
  isTwoWayBridgeConfigured,
} from '@/lib/google-sheets-bridge';
import { createRequestId, safeApiError } from '@/lib/logger';
import { getConfigOnly } from '@/lib/server-store';
import { parseJsonWithLimit } from '@/lib/validation';
import type { SpkPreflightResponse, SpkSkippedDuplicateItem } from '@/types/simon';

const spkPreflightBodySchema = z.object({
  items: z
    .array(
      z.object({
        noBerkas: z.string().trim().min(1).max(64),
        tahun: z.string().trim().regex(/^\d{4}$/),
        nama: z.string().trim().max(500).optional().default(''),
      })
    )
    .max(200)
    .default([]),
});

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, spkPreflightBodySchema, {
      maxBytes: 128 * 1024,
      invalidMessage: 'Daftar berkas untuk pengecekan baris tidak valid.',
    });

    const config = await getConfigOnly();
    if (!config.googleSheet || !isTwoWayBridgeConfigured(config.googleSheet)) {
      const resp: SpkPreflightResponse = {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: 'Koneksi 2 arah Google Apps Script belum dikonfigurasi.',
        liveDuplicates: [],
      };
      return NextResponse.json(resp, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }

    const res = await checkSpkTargetInSheets(config.googleSheet, body.items);
    if (!res.ok) {
      const resp: SpkPreflightResponse = {
        ok: false,
        code:
          res.code === 'APPS_SCRIPT_OUTDATED'
            ? 'APPS_SCRIPT_OUTDATED'
            : res.code === 'NOT_CONFIGURED'
            ? 'NOT_CONFIGURED'
            : 'SHEETS_ERROR',
        message: res.message,
        liveDuplicates: [],
      };
      return NextResponse.json(resp, {
        status: res.status || 502,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const liveDuplicates: SpkSkippedDuplicateItem[] = res.skippedDuplicates.map((d) => ({
      kunci: d.berkas || `${d.noBerkas || ''}/${d.tahun || ''}`,
      nama: d.nama || '',
      sumber: 'GOOGLE_SHEETS',
      ...(typeof d.existingRowExcel === 'number'
        ? { existingRowExcel: d.existingRowExcel }
        : {}),
      alasan:
        d.reason ||
        (typeof d.existingRowExcel === 'number'
          ? `Sudah tercatat di baris #${d.existingRowExcel} Google Sheets`
          : 'Sudah tercatat di Google Sheets'),
    }));

    const checkedAt = formatWaktuWib(new Date());
    const resp: SpkPreflightResponse = {
      ok: true,
      checkedAt,
      sheetName: res.sheetName,
      lastDataRow: res.lastDataRow,
      nextStartRow: res.nextStartRow,
      nextEndRow: res.nextEndRow,
      readyCount: res.readyCount,
      lastRowSummary: res.lastRowSummary,
      liveDuplicates,
      message:
        res.readyCount > 0
          ? `Siap masuk ke baris #${res.nextStartRow}${res.nextEndRow > res.nextStartRow ? ` - #${res.nextEndRow}` : ''} pada tab ${res.sheetName} (setelah baris terakhir #${res.lastDataRow}).`
          : `Baris kosong berikutnya adalah #${res.nextStartRow} pada tab ${res.sheetName} (setelah baris terakhir #${res.lastDataRow}).`,
    };

    return NextResponse.json(resp, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/spk/preflight',
      method: 'POST',
      requestId,
      fallbackMessage: 'Gagal memeriksa posisi baris live di Google Sheets.',
    });
  }
}
