export type Peran = 'ADMIN' | 'USER';

export type StatusStandar =
  | 'Diproses SPP'
  | '307'
  | 'LOKET'
  | 'PHP'
  | 'SP BA'
  | 'Disurati'
  | 'Ditutup'
  | 'Bermasalah'
  | 'Lainnya';

export type HalamanAktif =
  | 'beranda'
  | 'pantau'
  | 'rekap'
  | 'peta'
  | 'grafik'
  | 'kelola'
  | 'spk'
  | 'unggah'
  | 'riwayat'
  | 'perubahan'
  | 'atur'
  | 'kolom';
export type ModeImpor = 'GANTI_PENUH' | 'GABUNG';
export type KelolaTab = 'ALL' | 'AKTIF' | 'JANGGAL';
export type RentangGrafik = '6B' | 'ALL';
export type UrutanBerkas =
  | 'DEFAULT'
  | 'TERLAMA_POSISI'
  | 'TGL_POSISI_TERBARU'
  | 'TGL_POSISI_TERLAMA'
  | 'TGL_SPK_TERLAMA'
  | 'NO_BERKAS_ASC'
  | 'NO_BERKAS_DESC';

export type FilterVerifikasiKorsub = 'ALL' | 'TEMATIK' | 'SURVEI';

export interface RingkasanFilterKorsub {
  tematik: number;
  survei: number;
}

export interface TahapanBerkas {
  judul: string;
  tanggal: string;
  iso?: string;
  janggal: boolean;
  info: string;
}

export type KondisiTone =
  | 'emerald'
  | 'blue'
  | 'amber'
  | 'sky'
  | 'indigo'
  | 'rose'
  | 'orange'
  | 'slate';

export interface KondisiFaktaItem {
  label: string;
  nilai: string;
  sorot?: 'rose' | 'amber' | 'emerald' | 'blue';
}

export interface KondisiBerkasDetail {
  kode:
    | 'SELESAI_LOKET_PHP'
    | 'BELUM_SELESAI_NON_LOKET_PHP'
    | 'LEBIH_14_HARI'
    | 'BELUM_SETOR_PU'
    | 'PROSES_PG'
    | 'ANTRE_KORSUB'
    | 'ANTRE_KASI'
    | 'KASI_BELUM_SELESAI'
    | 'DATA_JANGGAL'
    | 'TIDAK_DI_UNGGAHAN';
  judul: string;
  lencana: string;
  tone: KondisiTone;
  penjelasan: string;
  fakta: KondisiFaktaItem[];
  saran?: string;
}

export interface LangkahTahapOpname {
  nomor: number;
  label: string;
  tanggal: string;
  status: 'selesai' | 'menunggu' | 'belum';
}

export interface AnalisisKondisiBerkas {
  adalahSelesai: boolean;
  tujuanAkhirDisarankan: 'LOKET' | 'PHP';
  daftarTagKondisi: { kode: string; label: string; tone: KondisiTone }[];
  langkahTahapan: LangkahTahapOpname[];
  rincianKondisi: KondisiBerkasDetail[];
}

export interface KemunculanGandaItem {
  rowExcel: number;
  berkas: string;
  nama: string;
  desa: string;
  kecamatan: string;
  kecamatanAsli?: string;
  permohonan: string;
  namaPU: string;
  namaPG: string;
  posisiAsli: string;
  tanggalPosisiISO: string | null;
  tanggalPosisiTeks: string;
  keterangan: string;
  terpilih: boolean;
}

export interface AnalisisBerkasGanda {
  jumlahMuncul: number;
  tingkatPerhatian: 'tinggi' | 'sedang';
  penyebabUtama: string;
  alasanDetail: string[];
  perbedaanBidang: string[];
  alasanDipilih: string;
  kemunculan: KemunculanGandaItem[];
  fieldBerbeda: {
    nama: boolean;
    desa: boolean;
    kecamatan: boolean;
    permohonan: boolean;
    posisi: boolean;
    tanggal: boolean;
    pu: boolean;
    pg: boolean;
  };
  berkasTerkaitDiDaftar: BerkasRecord[];
}

export interface BerkasRecord {
  id: string;
  rowExcel?: number;
  noBerkas: string;
  tahun: string;
  berkas: string;
  noBerkasUkur: string;
  nonUkur: string;
  nama: string;
  desa: string;
  kecamatanAsli: string;
  kecamatan: string;
  permohonan: string;
  namaPU: string;
  tglSPKISO: string;
  tglSetorPUISO: string;
  namaPG: string;
  korsubTematikISO: string;
  korsubSurveiISO: string;
  kasiISO: string;
  posisiAsli: string;
  statusStandar: StatusStandar | string;
  petugas: string;
  tanggalPosisiISO: string | null;
  tanggalPosisiTeks: string;
  keterangan: string;
  alihmediaSU: string;
  tahunJanggal: boolean;
  catatanTahunJanggal: string;
  tanggalJanggal: boolean;
  catatanTanggalJanggal: string;
  berkasGanda: boolean;
  catatanGanda: string;
  kemunculanGanda?: KemunculanGandaItem[];
  tidakDiUnggahanTerakhir: boolean;
  tahapan: TahapanBerkas[];
  version?: number;
}

export interface PemetaanStatus {
  kodeExcel: string;
  statusStandar: StatusStandar | string;
  keterangan: string;
}

export interface AliasPetugas {
  mentah: string;
  standar: string;
}

export interface IzinKeterangan {
  ADMIN: boolean;
  USER: boolean;
}

export interface TampilanKolomUser {
  keterangan: boolean;
  lamaDiPosisiTerakhir: boolean;
  statusStandar: boolean;
  tulisanAsliPosisi: boolean;
}

export type GoogleSheetSyncMode = 'ONE_WAY_URL' | 'TWO_WAY_APPS_SCRIPT';

export interface GoogleSheetConfig {
  url: string;
  namaSheet: string;
  terakhirTarik?: string;
  mode?: GoogleSheetSyncMode;
  appsScriptUrl?: string;
  bridgeToken?: string;
  autoPushKelola?: boolean;
  terakhirKirim?: string;
  statusSinkronTerakhir?: string;
  autoSyncEnabled?: boolean;
  autoSyncIntervalMinutes?: number;
  lastAutoSyncAtISO?: string;
  lastSyncedContentHash?: string;
}

export interface LaporanTemuanSync {
  id: string;
  waktuISO: string;
  waktuTeks: string;
  sumber: 'AUTO_SYNC' | 'MANUAL_SYNC' | 'IMPOR_EXCEL';
  namaFile: string;
  jumlahValid: number;
  barisKosongDilewati: number;
  barisErrorDilewati: number;
  berkasHilangCount: number;
  totalDuplikat?: number;
  totalAnomaliJanggal?: number;
  totalNamaBaru?: number;
  daftarDuplikat: DuplikatTemuan[];
  daftarAnomaliJanggal: AnomaliJanggalTemuan[];
  namaBaruList: [string, number][];
  sudahDitinjau: boolean;
}

export interface SheetSyncStatusResult {
  attempted: boolean;
  ok: boolean;
  action?: 'inserted' | 'updated' | 'deleted' | 'noop' | 'not_found';
  rowExcel?: number;
  message?: string;
}

export interface RiwayatUnggahanItem {
  id: string;
  waktu: string;
  namaFile: string;
  pengunggah: string;
  jumlahValid: number;
  daftarBerkasSnapshot: BerkasRecord[];
  punyaSnapshot?: boolean;
}

export interface OpnamePayload {
  masters: {
    PERMOHONAN: string[];
    NAMA_PU: string[];
    NAMA_PG: string[];
    POSISI: string[];
    KECAMATAN: string[];
  };
  records: string[][];
}

export interface DuplikatTemuan {
  kunci: string;
  jumlah: number;
  terpilihBaris: number;
  detail: string;
}

export interface AnomaliJanggalTemuan {
  kunci: string;
  baris: number;
  alasan: string;
}

export interface PratinjauImport {
  namaFile: string;
  jumlahValidBaru: number;
  totalSetelahGabungHilang: number;
  barisKosongDilewati: number;
  barisErrorDilewati: number;
  daftarDuplikat: DuplikatTemuan[];
  namaBaruList: [string, number][];
  daftarAnomaliJanggal: AnomaliJanggalTemuan[];
  berkasHilangCount: number;
  hasilBerkasBaruOnly: BerkasRecord[];
  hasilBerkas: BerkasRecord[];
}

export interface StatistikData {
  total: number;
  perStatus: Record<string, number>;
  ganda: number;
  janggal: number;
  lebih14: number;
  tidakDiUnggahan: number;
}

export interface AkunPeranInfo {
  username: string;
  nama: string;
  inisial: string;
  label: string;
  warnaDot: string;
  deskripsi: string;
}

export interface SimonConfig {
  izinKeterangan: IzinKeterangan;
  tampilanKolomUser: TampilanKolomUser;
  googleSheet?: GoogleSheetConfig;
  spkConfig?: SpkConfig;
  tabelPemetaanStatus: PemetaanStatus[];
  tabelNamaPetugas: AliasPetugas[];
  petugasDikenal: string[];
  versiUnggahanAktif: string;
  laporanSyncTerakhir?: LaporanTemuanSync;
}

export interface SpkMappingItem {
  mentah: string;
  standar: string;
}

export interface SpkConfig {
  pemetaanPU: SpkMappingItem[];
  pemetaanPermohonan: SpkMappingItem[];
}

export type SpkInputMode = 'PASTE_LIST' | 'AUTO_DETECT';

export interface DataUkurRawRow {
  rowExcel: number;
  berkasRaw: string;
  urutRaw: string;
  noSpk: string;
  tglEntryRaw: string;
  tglSpkRaw: string;
  namaRaw: string;
  desaRaw: string;
  kecamatanRaw: string;
  jenisKegiatanRaw: string;
  puTerdeteksi: string[];
  pembantuUkur: string[];
}

export interface DataUkurParseResult {
  sheetName: string;
  totalRowsScanned: number;
  totalValidRows: number;
  totalRows2026: number;
  puColumnsDetected: string[];
  rows: DataUkurRawRow[];
  parseTimeMs: number;
}

export interface SpkExistingIndexItem {
  id: string;
  noBerkas: string;
  tahun: string;
  berkas: string;
  rowExcel?: number;
  nama: string;
  posisiAsli: string;
  tglSPKISO: string;
}

export interface SpkCandidateRecord {
  uid: string;
  sourceRowExcel: number;
  noBerkas: string;
  tahun: string;
  kunci: string;
  noSpk: string;
  namaRaw: string;
  nama: string;
  desaRaw: string;
  desa: string;
  kecamatanRaw: string;
  kecamatan: string;
  jenisKegiatanRaw: string;
  permohonan: string;
  puRawList: string[];
  namaPU: string;
  tglSpkRaw: string;
  tglSPKISO: string;
  tglSPKTeks: string;
  posisiAsli: string;
  tanggalPosisiISO: string;
  sudahAdaDiOpname: boolean;
  existingInfo?: SpkExistingIndexItem;
  peringatan: string[];
  peringatanKritis: boolean;
  wilayahValidPeta: boolean;
  saranWilayah?: string;
}

export interface SpkCommitItemInput {
  sourceRowExcel?: number;
  noBerkas: string;
  tahun: string;
  nama: string;
  desa: string;
  kecamatanAsli: string;
  permohonan: string;
  namaPU: string;
  tglSPKISO: string;
}

export interface SpkVerifiedRow {
  rowExcel: number;
  noBerkas: string;
  tahun: string;
  berkas: string;
  nama: string;
  desa: string;
  kecamatan: string;
  permohonan: string;
  namaPU: string;
  tglSPKDisplay: string;
  posisiDisplay: string;
  tglPosisiDisplay: string;
  kolomProgresKosong: boolean;
  tanggalSesuaiFormat: boolean;
}

export interface SpkSkippedDuplicateItem {
  kunci: string;
  nama: string;
  sumber: 'DATABASE' | 'GOOGLE_SHEETS';
  existingRowExcel?: number;
  alasan: string;
}

export interface SpkCommitResponse {
  ok: boolean;
  code?: 'APPS_SCRIPT_OUTDATED' | 'SHEETS_ERROR' | 'ALL_DUPLICATES';
  message: string;
  insertedCount: number;
  insertedRecords: BerkasRecord[];
  verifiedRows: SpkVerifiedRow[];
  skippedDuplicates: SpkSkippedDuplicateItem[];
  sheetSync: SheetSyncStatusResult;
  sheetRange?: { startRow: number; endRow: number; sheetName: string };
}

export interface SpkPreflightLastRow {
  rowExcel: number;
  berkas: string;
  nama: string;
  posisi: string;
  filledColCount: number;
  isPartialRow: boolean;
}

export interface SpkPreflightResponse {
  ok: boolean;
  code?: 'APPS_SCRIPT_OUTDATED' | 'NOT_CONFIGURED' | 'SHEETS_ERROR';
  message: string;
  checkedAt?: string;
  sheetName?: string;
  lastDataRow?: number;
  nextStartRow?: number;
  nextEndRow?: number;
  readyCount?: number;
  lastRowSummary?: SpkPreflightLastRow | null;
  liveDuplicates: SpkSkippedDuplicateItem[];
}

export interface PersistedAppState {
  config: SimonConfig;
  daftarBerkas: BerkasRecord[];
  riwayatUnggahan: RiwayatUnggahanItem[];
}

export type MetrikPeta =
  | 'total'
  | 'aktif'
  | 'belumSetorPU'
  | 'lebih14'
  | 'persenTuntas'
  | 'anomali';

export type LevelPeta = 'DESA' | 'KECAMATAN';

export interface FiturDesaMeta {
  id: string;
  kodeDesa: string;
  kodeKec: string;
  desa: string;
  kecamatan: string;
  key: string;
  isKawasanHutan?: boolean;
}

export interface PetugasSpasialRingkas {
  nama: string;
  total: number;
  aktif: number;
  belumSetor: number;
}

export interface AgregasiWilayahSpasial {
  key: string;
  desa: string;
  kecamatan: string;
  kodeDesa?: string;
  isKawasanHutan?: boolean;
  /** Nilai `desa` yang paling sering muncul di data berkas (untuk parameter filter `/pantau`). */
  queryDesa: string;
  total: number;
  selesai: number;
  aktif: number;
  belumSetorPU: number;
  prosesPG: number;
  verifikasiKorsub: number;
  antreKasi: number;
  kasiBelumSelesai: number;
  lebih14: number;
  anomali: number;
  persenTuntas: number;
  perStatus: Record<string, number>;
  topPU: PetugasSpasialRingkas[];
  topPG: PetugasSpasialRingkas[];
  jumlahDesa?: number;
  desaBerberkas?: number;
}

export interface BerkasBelumTerpetakanGroup {
  pairKey: string;
  kecamatan: string;
  desa: string;
  jumlah: number;
  saran: string;
  contohNoBerkas: string[];
}

export interface RingkasanSpasialKabupaten {
  totalBerkas: number;
  totalTerpetakan: number;
  totalBelumTerpetakan: number;
  totalDesaResmi: number;
  desaBerberkas: number;
  kecamatanBerberkas: number;
  perDesa: Map<string, AgregasiWilayahSpasial>;
  perKecamatan: Map<string, AgregasiWilayahSpasial>;
  daftarDesa: AgregasiWilayahSpasial[];
  daftarKecamatan: AgregasiWilayahSpasial[];
  belumTerpetakan: BerkasBelumTerpetakanGroup[];
}

export type AksiPerubahanKelola = 'TAMBAH' | 'UBAH' | 'HAPUS';

export type ModeUbahKelola =
  | 'edit_berkas'
  | 'quick_posisi'
  | 'quick_tanggal'
  | 'quick_keterangan';

export interface FieldDiffItem {
  field: string;
  label: string;
  lama: string;
  baru: string;
}

export interface PerbandinganFieldRow extends FieldDiffItem {
  berubah: boolean;
}

export interface BerkasAuditSnapshot {
  id: string;
  rowExcel?: number;
  noBerkas: string;
  tahun: string;
  berkas: string;
  noBerkasUkur: string;
  nonUkur: string;
  nama: string;
  desa: string;
  kecamatanAsli: string;
  kecamatan: string;
  permohonan: string;
  namaPU: string;
  tglSPKISO: string;
  tglSetorPUISO: string;
  namaPG: string;
  korsubTematikISO: string;
  korsubSurveiISO: string;
  kasiISO: string;
  posisiAsli: string;
  statusStandar: string;
  petugas: string;
  tanggalPosisiISO: string | null;
  tanggalPosisiTeks: string;
  keterangan: string;
  alihmediaSU: string;
}

export interface DetailPerubahanKelola {
  mode?: ModeUbahKelola;
  fields: FieldDiffItem[];
  ringkasan?: Record<string, string>;
  snapshotSebelum?: BerkasAuditSnapshot | null;
  snapshotSesudah?: BerkasAuditSnapshot | null;
  isUndo?: boolean;
  undoFromAuditId?: number;
  undoneAtISO?: string;
  undoneBy?: string;
  undoAuditId?: number;
}

export interface RiwayatPerubahanItem {
  id: number;
  berkasId: string;
  berkasLabel: string;
  namaPemohon: string;
  wilayah: string;
  aksi: AksiPerubahanKelola;
  diubahOleh: string;
  posisiLama: string | null;
  posisiBaru: string | null;
  statusLama: string | null;
  statusBaru: string | null;
  keterangan: string;
  tanggalWib: string;
  waktuISO: string;
  jamWib: string;
  bisaUndo: boolean;
  jumlahPerubahanHariIni: number;
  detailPerubahan: DetailPerubahanKelola;
}

export interface RingkasanPerubahanHari {
  tanggalWib: string;
  total: number;
  berkasUnik: number;
  ditambah: number;
  diubah: number;
  dihapus: number;
}

export interface RingkasanPerubahanPeriode {
  total: number;
  berkasUnik: number;
  ditambah: number;
  diubah: number;
  dihapus: number;
}
