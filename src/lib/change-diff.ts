import type {
  AksiPerubahanKelola,
  BerkasAuditSnapshot,
  BerkasRecord,
  DetailPerubahanKelola,
  FieldDiffItem,
  ModeUbahKelola,
  PerbandinganFieldRow,
} from '@/types/simon';

export const RETENSI_RIWAYAT_HARI = 7;
export const SUMBER_AUDIT_KELOLA = 'KELOLA_ADMIN';

function normText(value: unknown): string {
  const s = String(value ?? '').trim();
  return s === '-' ? '' : s;
}

function formatIsoToIndo(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return value.trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function tampilkanNilai(value: string, isDate = false): string {
  const clean = value.trim();
  if (!clean) return '-';
  return isDate ? formatIsoToIndo(clean) : clean;
}

function ambilKecamatan(b: Partial<BerkasRecord>): string {
  return normText(b.kecamatanAsli) || normText(b.kecamatan);
}

export function formatWilayahRingkas(desa?: string | null, kecamatan?: string | null): string {
  const d = normText(desa);
  const k = normText(kecamatan);
  if (d && k) return `${d}, ${k}`;
  return d || k || '-';
}

export function formatBerkasLabel(b: Partial<BerkasRecord>): string {
  const utama = normText(b.berkas);
  if (utama) return utama;
  const no = normText(b.noBerkas);
  const thn = normText(b.tahun);
  if (no && thn) return `${no}/${thn}`;
  return no || normText(b.noBerkasUkur) || normText(b.id) || '-';
}

export function labelModeUbah(mode?: ModeUbahKelola | string | null): string {
  if (mode === 'quick_posisi') return 'Ubah Cepat Posisi';
  if (mode === 'quick_tanggal') return 'Ubah Cepat Tanggal';
  if (mode === 'quick_keterangan') return 'Ubah Cepat Keterangan';
  if (mode === 'edit_berkas') return 'Edit Lengkap';
  return 'Perubahan Data';
}

interface TrackedFieldSpec {
  field: string;
  label: string;
  isDate?: boolean;
  read: (b: Partial<BerkasRecord> | Partial<BerkasAuditSnapshot>) => string;
}

const TRACKED_BERKAS_FIELDS: TrackedFieldSpec[] = [
  { field: 'noBerkas', label: 'No. Berkas', read: (b) => normText(b.noBerkas) },
  { field: 'tahun', label: 'Tahun', read: (b) => normText(b.tahun) },
  { field: 'noBerkasUkur', label: 'No. Berkas Ukur', read: (b) => normText(b.noBerkasUkur) },
  { field: 'nonUkur', label: 'Non Ukur', read: (b) => normText(b.nonUkur) },
  { field: 'nama', label: 'Nama Pemohon', read: (b) => normText(b.nama) },
  { field: 'desa', label: 'Desa', read: (b) => normText(b.desa) },
  { field: 'kecamatan', label: 'Kecamatan', read: (b) => ambilKecamatan(b) },
  { field: 'permohonan', label: 'Jenis Permohonan', read: (b) => normText(b.permohonan) },
  { field: 'namaPU', label: 'Nama PU', read: (b) => normText(b.namaPU) },
  { field: 'tglSPKISO', label: 'Tanggal SPK', isDate: true, read: (b) => normText(b.tglSPKISO) },
  {
    field: 'tglSetorPUISO',
    label: 'Tgl Setor PU',
    isDate: true,
    read: (b) => normText(b.tglSetorPUISO),
  },
  { field: 'namaPG', label: 'Nama PG & Entry SU', read: (b) => normText(b.namaPG) },
  {
    field: 'korsubTematikISO',
    label: 'Korsub Tematik',
    isDate: true,
    read: (b) => normText(b.korsubTematikISO),
  },
  {
    field: 'korsubSurveiISO',
    label: 'Korsub Survei',
    isDate: true,
    read: (b) => normText(b.korsubSurveiISO),
  },
  { field: 'kasiISO', label: 'Kasi', isDate: true, read: (b) => normText(b.kasiISO) },
  { field: 'posisiAsli', label: 'Posisi', read: (b) => normText(b.posisiAsli) },
  { field: 'statusStandar', label: 'Status', read: (b) => normText(b.statusStandar) },
  {
    field: 'tanggalPosisiISO',
    label: 'Tanggal Posisi',
    isDate: true,
    read: (b) => normText(b.tanggalPosisiISO),
  },
  { field: 'keterangan', label: 'Keterangan', read: (b) => normText(b.keterangan) },
];

/**
 * Membandingkan 2 versi BerkasRecord dan hanya mengembalikan kolom yang benar-benar berubah.
 */
export function hitungDiffBerkas(lama: BerkasRecord, baru: BerkasRecord): FieldDiffItem[] {
  const diffs: FieldDiffItem[] = [];
  for (const spec of TRACKED_BERKAS_FIELDS) {
    const valLama = spec.read(lama);
    const valBaru = spec.read(baru);
    if (valLama !== valBaru) {
      diffs.push({
        field: spec.field,
        label: spec.label,
        lama: tampilkanNilai(valLama, spec.isDate),
        baru: tampilkanNilai(valBaru, spec.isDate),
      });
    }
  }
  return diffs;
}

/**
 * Membentuk ringkasan field utama berkas untuk snapshot TAMBAH atau HAPUS.
 */
export function buatRingkasanBerkasAudit(record: BerkasRecord): Record<string, string> {
  const out: Record<string, string> = {};
  const setIf = (label: string, value: string) => {
    const clean = value.trim();
    if (clean && clean !== '-') out[label] = clean;
  };

  setIf('No. Berkas', formatBerkasLabel(record));
  setIf('Nama Pemohon', normText(record.nama));
  setIf('Wilayah', formatWilayahRingkas(record.desa, ambilKecamatan(record)));
  setIf('Permohonan', normText(record.permohonan));
  setIf('Posisi', normText(record.posisiAsli));
  setIf('Status', normText(record.statusStandar));
  setIf('Tanggal Posisi', tampilkanNilai(normText(record.tanggalPosisiISO), true));
  setIf('Nama PU', normText(record.namaPU));
  setIf('Keterangan', normText(record.keterangan));
  return out;
}

export function buatSnapshotAuditBerkas(record: BerkasRecord): BerkasAuditSnapshot {
  return {
    id: record.id,
    ...(typeof record.rowExcel === 'number' ? { rowExcel: record.rowExcel } : {}),
    noBerkas: String(record.noBerkas || ''),
    tahun: String(record.tahun || ''),
    berkas: String(record.berkas || ''),
    noBerkasUkur: String(record.noBerkasUkur || ''),
    nonUkur: String(record.nonUkur || ''),
    nama: String(record.nama || ''),
    desa: String(record.desa || ''),
    kecamatanAsli: String(record.kecamatanAsli || ''),
    kecamatan: String(record.kecamatan || '-'),
    permohonan: String(record.permohonan || ''),
    namaPU: String(record.namaPU || ''),
    tglSPKISO: String(record.tglSPKISO || ''),
    tglSetorPUISO: String(record.tglSetorPUISO || ''),
    namaPG: String(record.namaPG || ''),
    korsubTematikISO: String(record.korsubTematikISO || ''),
    korsubSurveiISO: String(record.korsubSurveiISO || ''),
    kasiISO: String(record.kasiISO || ''),
    posisiAsli: String(record.posisiAsli || ''),
    statusStandar: String(record.statusStandar || 'Lainnya'),
    petugas: String(record.petugas || '-'),
    tanggalPosisiISO: record.tanggalPosisiISO ? String(record.tanggalPosisiISO) : null,
    tanggalPosisiTeks: String(record.tanggalPosisiTeks || '-'),
    keterangan: String(record.keterangan || ''),
    alihmediaSU: String(record.alihmediaSU || ''),
  };
}

function parseSnapshotSafe(raw: unknown): BerkasAuditSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  return {
    id: r.id,
    ...(typeof r.rowExcel === 'number' && Number.isFinite(r.rowExcel)
      ? { rowExcel: r.rowExcel }
      : {}),
    noBerkas: String(r.noBerkas ?? ''),
    tahun: String(r.tahun ?? ''),
    berkas: String(r.berkas ?? ''),
    noBerkasUkur: String(r.noBerkasUkur ?? ''),
    nonUkur: String(r.nonUkur ?? ''),
    nama: String(r.nama ?? ''),
    desa: String(r.desa ?? ''),
    kecamatanAsli: String(r.kecamatanAsli ?? ''),
    kecamatan: String(r.kecamatan ?? '-'),
    permohonan: String(r.permohonan ?? ''),
    namaPU: String(r.namaPU ?? ''),
    tglSPKISO: String(r.tglSPKISO ?? ''),
    tglSetorPUISO: String(r.tglSetorPUISO ?? ''),
    namaPG: String(r.namaPG ?? ''),
    korsubTematikISO: String(r.korsubTematikISO ?? ''),
    korsubSurveiISO: String(r.korsubSurveiISO ?? ''),
    kasiISO: String(r.kasiISO ?? ''),
    posisiAsli: String(r.posisiAsli ?? ''),
    statusStandar: String(r.statusStandar ?? 'Lainnya'),
    petugas: String(r.petugas ?? '-'),
    tanggalPosisiISO: typeof r.tanggalPosisiISO === 'string' ? r.tanggalPosisiISO : null,
    tanggalPosisiTeks: String(r.tanggalPosisiTeks ?? '-'),
    keterangan: String(r.keterangan ?? ''),
    alihmediaSU: String(r.alihmediaSU ?? ''),
  };
}

export function dapatDiUndo(params: {
  aksi: AksiPerubahanKelola;
  detailPerubahan: DetailPerubahanKelola;
}): boolean {
  if (params.detailPerubahan.undoneAtISO) return false;
  if (params.aksi === 'UBAH' || params.aksi === 'HAPUS') {
    return Boolean(params.detailPerubahan.snapshotSebelum);
  }
  if (params.aksi === 'TAMBAH') {
    return Boolean(params.detailPerubahan.snapshotSesudah);
  }
  return false;
}

/**
 * Membangun tabel perbandingan lengkap Sebelum vs Sesudah (19 kolom) untuk modal View Compare.
 * Jika entri adalah catatan legacy tanpa snapshot penuh, otomatis jatuh kembali ke `fields` diff.
 */
export function bangunPerbandinganLengkap(params: {
  aksi: AksiPerubahanKelola;
  detailPerubahan: DetailPerubahanKelola;
}): { rows: PerbandinganFieldRow[]; hasFullSnapshot: boolean } {
  const { aksi, detailPerubahan } = params;
  const before = detailPerubahan.snapshotSebelum ?? null;
  const after = detailPerubahan.snapshotSesudah ?? null;

  if (before || after) {
    const rows: PerbandinganFieldRow[] = TRACKED_BERKAS_FIELDS.map((spec) => {
      const rawLama = before ? spec.read(before) : '';
      const rawBaru = after ? spec.read(after) : '';
      const lama = tampilkanNilai(rawLama, spec.isDate);
      const baru = tampilkanNilai(rawBaru, spec.isDate);
      const berubah =
        aksi === 'TAMBAH'
          ? rawBaru !== ''
          : aksi === 'HAPUS'
          ? rawLama !== ''
          : rawLama !== rawBaru;
      return {
        field: spec.field,
        label: spec.label,
        lama,
        baru,
        berubah,
      };
    });
    return { rows, hasFullSnapshot: true };
  }

  if (detailPerubahan.fields.length > 0) {
    return {
      rows: detailPerubahan.fields.map((f) => ({
        ...f,
        berubah: f.lama !== f.baru,
      })),
      hasFullSnapshot: false,
    };
  }

  if (detailPerubahan.ringkasan) {
    const rows: PerbandinganFieldRow[] = Object.entries(detailPerubahan.ringkasan).map(
      ([label, val]) => ({
        field: label,
        label,
        lama: aksi === 'HAPUS' ? val : '-',
        baru: aksi === 'TAMBAH' ? val : '-',
        berubah: true,
      })
    );
    return { rows, hasFullSnapshot: false };
  }

  return { rows: [], hasFullSnapshot: false };
}

/**
 * Menormalkan detail perubahan untuk baris legacy (sebelum kolom detail_perubahan diisi)
 * agar catatan lama yang masih berada dalam 7 hari terakhir tetap terbaca rapi di UI.
 */
export function normalisasiDetailPerubahan(params: {
  rawDetail: unknown;
  aksi: AksiPerubahanKelola;
  posisiLama?: string | null;
  posisiBaru?: string | null;
  statusLama?: string | null;
  statusBaru?: string | null;
  keterangan?: string;
}): DetailPerubahanKelola {
  const obj =
    params.rawDetail && typeof params.rawDetail === 'object'
      ? (params.rawDetail as Partial<DetailPerubahanKelola>)
      : {};

  const modeRaw = obj.mode ?? params.keterangan;
  const mode: ModeUbahKelola | undefined =
    modeRaw === 'quick_posisi' ||
    modeRaw === 'quick_tanggal' ||
    modeRaw === 'quick_keterangan' ||
    modeRaw === 'edit_berkas'
      ? modeRaw
      : undefined;

  const fields: FieldDiffItem[] = Array.isArray(obj.fields)
    ? obj.fields
        .filter(
          (f): f is FieldDiffItem =>
            Boolean(f && typeof f === 'object' && typeof f.label === 'string')
        )
        .map((f) => ({
          field: String(f.field || ''),
          label: String(f.label || ''),
          lama: String(f.lama ?? '-'),
          baru: String(f.baru ?? '-'),
        }))
    : [];

  if (fields.length === 0 && params.aksi === 'UBAH') {
    const pLama = normText(params.posisiLama);
    const pBaru = normText(params.posisiBaru);
    if (pLama !== pBaru) {
      fields.push({
        field: 'posisiAsli',
        label: 'Posisi',
        lama: pLama || '-',
        baru: pBaru || '-',
      });
    }
    const sLama = normText(params.statusLama);
    const sBaru = normText(params.statusBaru);
    if (sLama !== sBaru) {
      fields.push({
        field: 'statusStandar',
        label: 'Status',
        lama: sLama || '-',
        baru: sBaru || '-',
      });
    }
  }

  const ringkasan: Record<string, string> | undefined =
    obj.ringkasan && typeof obj.ringkasan === 'object' && !Array.isArray(obj.ringkasan)
      ? Object.fromEntries(
          Object.entries(obj.ringkasan)
            .filter(([, v]) => typeof v === 'string' && v.trim() !== '')
            .map(([k, v]) => [k, String(v)])
        )
      : undefined;

  const snapshotSebelum = parseSnapshotSafe(obj.snapshotSebelum);
  const snapshotSesudah = parseSnapshotSafe(obj.snapshotSesudah);
  const isUndo = obj.isUndo === true ? true : undefined;
  const undoFromAuditId =
    typeof obj.undoFromAuditId === 'number' && Number.isFinite(obj.undoFromAuditId)
      ? obj.undoFromAuditId
      : undefined;
  const undoneAtISO =
    typeof obj.undoneAtISO === 'string' && obj.undoneAtISO.trim()
      ? obj.undoneAtISO
      : undefined;
  const undoneBy =
    typeof obj.undoneBy === 'string' && obj.undoneBy.trim() ? obj.undoneBy : undefined;
  const undoAuditId =
    typeof obj.undoAuditId === 'number' && Number.isFinite(obj.undoAuditId)
      ? obj.undoAuditId
      : undefined;

  return {
    ...(mode ? { mode } : {}),
    fields,
    ...(ringkasan && Object.keys(ringkasan).length > 0 ? { ringkasan } : {}),
    ...(snapshotSebelum ? { snapshotSebelum } : {}),
    ...(snapshotSesudah ? { snapshotSesudah } : {}),
    ...(isUndo ? { isUndo } : {}),
    ...(undoFromAuditId !== undefined ? { undoFromAuditId } : {}),
    ...(undoneAtISO ? { undoneAtISO } : {}),
    ...(undoneBy ? { undoneBy } : {}),
    ...(undoAuditId !== undefined ? { undoAuditId } : {}),
  };
}
