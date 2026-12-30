import { z } from 'zod';
import { RequestValidationError } from '@/lib/logger';

const optStr = (maxLen: number) =>
  z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .optional()
    .transform((v) => {
      if (v === null || v === undefined) return '';
      return String(v).trim().slice(0, maxLen);
    });

const optRawStr = (maxLen: number) =>
  z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .optional()
    .transform((v) => {
      if (v === null || v === undefined) return undefined;
      return String(v).slice(0, maxLen);
    });

export const berkasIdParamSchema = z
  .string()
  .trim()
  .min(1, 'ID berkas tidak valid.')
  .max(120, 'ID berkas terlalu panjang.');

export const snapshotIdParamSchema = z
  .string()
  .trim()
  .min(1, 'ID versi snapshot tidak valid.')
  .max(120, 'ID versi snapshot terlalu panjang.');

export const loginBodySchema = z.object({
  username: z.string().trim().min(1, 'Username wajib diisi.').max(64),
  pin: z.string().max(128).optional(),
  password: z.string().max(128).optional(),
});

export const createBerkasSchema = z.object({
  noBerkas: z.string().trim().min(1, 'Nomor berkas wajib diisi.').max(64),
  tahun: z.string().trim().min(1, 'Tahun wajib diisi.').max(16),
  nama: z.string().trim().min(1, 'Nama pemohon wajib diisi.').max(500),
  noBerkasUkur: optStr(120).optional().default(''),
  nonUkur: optStr(120).optional().default(''),
  desa: optStr(160).optional().default(''),
  kecamatanAsli: optStr(160).optional().default(''),
  permohonan: optStr(500).optional().default(''),
  namaPU: optStr(160).optional().default(''),
  tglSPKISO: optStr(32).optional().default(''),
  tglSetorPUISO: optStr(32).optional().default(''),
  namaPG: optStr(160).optional().default(''),
  korsubTematikISO: optStr(32).optional().default(''),
  korsubSurveiISO: optStr(32).optional().default(''),
  kasiISO: optStr(32).optional().default(''),
  posisiAsli: optStr(160).optional().default(''),
  tanggalPosisiISO: optStr(32).optional().default(''),
  keterangan: optStr(4000).optional().default(''),
});

export const patchBerkasSchema = z.object({
  mode: z.enum(['quick_posisi', 'quick_tanggal', 'quick_keterangan']).optional(),
  expectedVersion: z.number().int().positive().optional(),
  noBerkas: optRawStr(64),
  tahun: optRawStr(16),
  noBerkasUkur: optRawStr(120),
  nonUkur: optRawStr(120),
  nama: optRawStr(500),
  desa: optRawStr(160),
  kecamatanAsli: optRawStr(160),
  permohonan: optRawStr(500),
  namaPU: optRawStr(160),
  tglSPKISO: optRawStr(32),
  tglSetorPUISO: optRawStr(32),
  namaPG: optRawStr(160),
  korsubTematikISO: optRawStr(32),
  korsubSurveiISO: optRawStr(32),
  kasiISO: optRawStr(32),
  posisiAsli: optRawStr(160),
  tanggalPosisiISO: optRawStr(32),
  keterangan: optRawStr(4000),
});

export const aturanBodySchema = z.object({
  tabelPemetaanStatus: z
    .array(
      z.object({
        kodeExcel: z.string().trim().min(1).max(160),
        statusStandar: z.string().trim().min(1).max(64),
        keterangan: z.string().max(500).default(''),
      })
    )
    .max(500),
  tabelNamaPetugas: z
    .array(
      z.object({
        mentah: z.string().trim().min(1).max(160),
        standar: z.string().trim().min(1).max(160),
      })
    )
    .max(1000),
});

export const kolomPatchSchema = z.object({
  tampilanKolomUser: z
    .object({
      keterangan: z.boolean().optional(),
      lamaDiPosisiTerakhir: z.boolean().optional(),
      statusStandar: z.boolean().optional(),
      tulisanAsliPosisi: z.boolean().optional(),
    })
    .optional(),
  userVisible: z.boolean().optional(),
});

const berkasImportRecordSchema = z
  .object({
    id: z.string().trim().min(1).max(120),
    rowExcel: z.number().int().optional(),
    noBerkas: optStr(64),
    tahun: optStr(16),
    berkas: optStr(80).optional(),
    noBerkasUkur: optStr(120).optional().default(''),
    nonUkur: optStr(120).optional().default(''),
    nama: optStr(500),
    desa: optStr(160).optional().default(''),
    kecamatanAsli: optStr(160).optional().default(''),
    kecamatan: optStr(160).optional().default('-'),
    permohonan: optStr(500).optional().default('-'),
    namaPU: optStr(160).optional().default(''),
    tglSPKISO: optStr(32).optional().default(''),
    tglSetorPUISO: optStr(32).optional().default(''),
    namaPG: optStr(160).optional().default(''),
    korsubTematikISO: optStr(32).optional().default(''),
    korsubSurveiISO: optStr(32).optional().default(''),
    kasiISO: optStr(32).optional().default(''),
    posisiAsli: optStr(160).optional().default(''),
    statusStandar: optStr(64).optional().default('Lainnya'),
    petugas: optStr(160).optional().default('-'),
    tanggalPosisiISO: z
      .union([z.string(), z.null(), z.undefined()])
      .transform((v) => (typeof v === 'string' ? v.trim().slice(0, 32) : null)),
    tanggalPosisiTeks: optStr(64).optional().default('-'),
    keterangan: optStr(4000).optional().default(''),
    alihmediaSU: optStr(160).optional().default(''),
    tahunJanggal: z.boolean().optional().default(false),
    catatanTahunJanggal: optStr(1000).optional().default(''),
    tanggalJanggal: z.boolean().optional().default(false),
    catatanTanggalJanggal: optStr(2000).optional().default(''),
    berkasGanda: z.boolean().optional().default(false),
    catatanGanda: optStr(4000).optional().default(''),
    kemunculanGanda: z.array(z.any()).max(50).optional(),
    tidakDiUnggahanTerakhir: z.boolean().optional().default(false),
    tahapan: z.array(z.any()).max(20).optional().default([]),
  })
  .passthrough();

export const unggahBodySchema = z.object({
  namaFile: z.string().trim().max(240).optional(),
  modeImpor: z.enum(['GANTI_PENUH', 'GABUNG']).optional(),
  daftarBerkas: z
    .array(berkasImportRecordSchema)
    .min(1, 'Data berkas unggahan tidak boleh kosong.')
    .max(25_000, 'Jumlah baris unggahan melebihi batas maksimal 25.000 berkas.'),
  ringkasanTemuan: z
    .object({
      barisKosongDilewati: z.number().int().min(0).optional(),
      barisErrorDilewati: z.number().int().min(0).optional(),
      berkasHilangCount: z.number().int().min(0).optional(),
      daftarDuplikat: z.array(z.any()).max(5000).optional(),
      daftarAnomaliJanggal: z.array(z.any()).max(10000).optional(),
      namaBaruList: z.array(z.tuple([z.string(), z.number()])).max(1000).optional(),
    })
    .optional(),
});

export const sheetsConfigPutSchema = z.object({
  clear: z.boolean().optional(),
  mode: z.enum(['ONE_WAY_URL', 'TWO_WAY_APPS_SCRIPT']).optional(),
  url: z.string().max(600).optional(),
  appsScriptUrl: z.string().max(600).optional(),
  bridgeToken: z.string().max(160).optional(),
  autoPushKelola: z.boolean().optional(),
  autoSyncEnabled: z.boolean().optional(),
  autoSyncIntervalMinutes: z.number().finite().min(1).max(1440).optional(),
  namaSheet: z.string().max(120).optional(),
});

export const sheetsActionPostSchema = z.object({
  action: z.enum(['ping', 'pull']).optional(),
  mode: z.enum(['ONE_WAY_URL', 'TWO_WAY_APPS_SCRIPT']).optional(),
  url: z.string().max(600).optional(),
  appsScriptUrl: z.string().max(600).optional(),
  bridgeToken: z.string().max(160).optional(),
  autoPushKelola: z.boolean().optional(),
  autoSyncEnabled: z.boolean().optional(),
  autoSyncIntervalMinutes: z.number().finite().min(1).max(1440).optional(),
  namaSheet: z.string().max(120).optional(),
  simpanLink: z.boolean().optional(),
});

export const webhookSheetsBodySchema = z.object({
  token: z.string().max(200).optional(),
  action: z.string().trim().min(1).max(64),
  rowExcel: z.number().int().min(1).max(1_000_000).optional(),
  record: z.record(z.string(), z.unknown()).optional(),
});

const isoDateParam = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');

export const perubahanQuerySchema = z.object({
  dari: isoDateParam.optional(),
  sampai: isoDateParam.optional(),
  aksi: z.enum(['ALL', 'TAMBAH', 'UBAH', 'HAPUS']).optional().default('ALL'),
  q: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(10).max(200).optional().default(50),
});

const spkCommitItemSchema = z.object({
  sourceRowExcel: z.number().int().min(1).max(1_000_000).optional(),
  noBerkas: z.string().trim().min(1, 'Nomor berkas wajib diisi.').max(64),
  tahun: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Tahun berkas harus 4 digit (contoh: 2026).'),
  nama: z.string().trim().min(1, 'Nama pemohon wajib diisi.').max(500),
  desa: z.string().trim().min(1, 'Nama desa wajib diisi.').max(160),
  kecamatanAsli: z.string().trim().min(1, 'Nama kecamatan wajib diisi.').max(160),
  permohonan: z.string().trim().min(1, 'Jenis permohonan wajib diisi.').max(500),
  namaPU: z.string().trim().min(1, 'Nama Petugas Ukur (PU) wajib diisi.').max(160),
  tglSPKISO: isoDateParam,
});

export const spkCommitBodySchema = z.object({
  items: z
    .array(spkCommitItemSchema)
    .min(1, 'Pilih minimal 1 berkas SPK untuk diinput.')
    .max(200, 'Maksimal 200 berkas SPK per pengiriman agar proses tetap cepat dan aman.'),
  skipSheetsSync: z.boolean().optional().default(false),
});

const spkMappingItemSchema = z.object({
  mentah: z.string().trim().min(1, 'Nilai asal tidak boleh kosong.').max(200),
  standar: z.string().trim().min(1, 'Nilai baku tidak boleh kosong.').max(240),
});

export const spkConfigPutSchema = z.object({
  pemetaanPU: z.array(spkMappingItemSchema).max(500),
  pemetaanPermohonan: z.array(spkMappingItemSchema).max(500),
});

/**
 * Membaca body JSON dengan batas ukuran eksplisit (anti-DoS) serta validasi Zod.
 */
export async function parseJsonWithLimit<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
  options?: { maxBytes?: number; invalidMessage?: string }
): Promise<{ rawText: string; data: z.infer<T> }> {
  const maxBytes = options?.maxBytes ?? 512 * 1024;
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new RequestValidationError(
      `Ukuran permintaan melebihi batas maksimal (${Math.round(maxBytes / 1024)} KB).`,
      413
    );
  }

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new RequestValidationError(
      `Ukuran permintaan melebihi batas maksimal (${Math.round(maxBytes / 1024)} KB).`,
      413
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new RequestValidationError(
      options?.invalidMessage || 'Format payload JSON tidak valid.',
      400
    );
  }

  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw new RequestValidationError(
      firstIssue?.message || options?.invalidMessage || 'Payload permintaan tidak valid.',
      400
    );
  }

  return { rawText, data: result.data };
}
