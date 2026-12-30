import opnameDuplikatJson from './opname-duplikat.json';
import type {
  AkunPeranInfo,
  AliasPetugas,
  IzinKeterangan,
  KemunculanGandaItem,
  PemetaanStatus,
  Peran,
  SpkMappingItem,
  StatusStandar,
  TampilanKolomUser,
} from '@/types/simon';

export const OPNAME_DUPLIKAT: Record<string, KemunculanGandaItem[]> =
  opnameDuplikatJson as unknown as Record<string, KemunculanGandaItem[]>;

export const UKURAN_HALAMAN = 50;
export const MAX_SNAPSHOTS = 6;

export const BULAN_ID: string[] = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export const BULAN_PANJANG: string[] = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export const STATUS_STANDAR_LIST: StatusStandar[] = [
  'Diproses SPP',
  '307',
  'LOKET',
  'PHP',
  'SP BA',
  'Disurati',
  'Ditutup',
  'Bermasalah',
  'Lainnya',
];

export const STATUS_TUNTAS_SET = new Set<string>(['PHP', 'Ditutup']);

export const KODE_NON_PETUGAS = new Set<string>([
  'SELESAI',
  'LOKET',
  'DISURATI',
  'DITUTUP',
  'ERROR',
  'SP BA',
  '307',
  'ALIHMEDIA BT',
  'ALIHMEDIA SU',
]);

export const PERMOHONAN_LOKET_SET = new Set<string>([
  'PENGUKURAN DAN PEMETAAN KADASTRAL',
  'PENGEMBALIAN BATAS',
]);

export const AKUN_PERAN: Record<Peran, AkunPeranInfo> = {
  ADMIN: {
    username: 'admin',
    nama: 'Admin',
    inisial: 'AD',
    label: 'Dashboard Admin',
    warnaDot: 'bg-emerald-400',
    deskripsi:
      'Masuk sebagai Admin untuk menambah, mengubah, menghapus berkas, impor Excel, dan mengatur sistem.',
  },
  USER: {
    username: 'user',
    nama: 'Pengguna',
    inisial: 'US',
    label: 'Dashboard User',
    warnaDot: 'bg-brand-blue',
    deskripsi: 'Pantau posisi dan rincian berkas OPNAME.',
  },
};

export const DEFAULT_IZIN_KETERANGAN: IzinKeterangan = {
  ADMIN: true,
  USER: true,
};

export const DEFAULT_TAMPILAN_KOLOM_USER: TampilanKolomUser = {
  keterangan: true,
  lamaDiPosisiTerakhir: true,
  statusStandar: true,
  tulisanAsliPosisi: true,
};

export const DEFAULT_PEMETAAN_STATUS: PemetaanStatus[] = [
  {
    kodeExcel: 'SELESAI',
    statusStandar: 'PHP',
    keterangan: 'Tuntas SPP (Pengukuran & Pemetaan Kadastral dan Pengembalian Batas ke LOKET, lainnya ke PHP)',
  },
  {
    kodeExcel: 'LOKET',
    statusStandar: 'LOKET',
    keterangan: 'LOKET (Pengukuran & Pemetaan Kadastral / Pengembalian Batas) atau PHP (jenis permohonan lain)',
  },
  {
    kodeExcel: 'DISURATI',
    statusStandar: 'Disurati',
    keterangan: 'Surat pemberitahuan/panggilan telah dikirim ke pemohon',
  },
  {
    kodeExcel: 'DITUTUP',
    statusStandar: 'Ditutup',
    keterangan: 'Berkas ditutup atau dicabut oleh pemohon',
  },
  {
    kodeExcel: 'ERROR',
    statusStandar: 'Bermasalah',
    keterangan: 'Terdapat kendala teknis batas atau gambar bidang',
  },
  {
    kodeExcel: 'SP BA',
    statusStandar: 'SP BA',
    keterangan: 'Surat Pernyataan dan Berita Acara',
  },
  {
    kodeExcel: '307',
    statusStandar: '307',
    keterangan: 'Proses selesai dari SPP sebelum ke LOKET dan PHP',
  },
];

export const DEFAULT_NAMA_PETUGAS: AliasPetugas[] = [
  { mentah: 'SOEKARNO', standar: 'SUKARNO' },
  { mentah: 'PK KARNO', standar: 'SUKARNO' },
  { mentah: 'P. HARI', standar: 'P HARI' },
  { mentah: 'SULIKAH S.', standar: 'SULIKAH' },
];

/** Daftar baku Nama PU aktual pada tab OPNAME (Google Sheet Opname Berkas SP 2026). */
export const DEFAULT_SPK_MASTER_PU_BAKU: string[] = [
  'ABDUL SALAM A.',
  'AYUSTIN',
  'DEDY SETIAWAN',
  'FATONI',
  'KHOLIL',
  'NABILA A. FILZANI',
  'NOFI LAILI R',
  'NUR AINIYAH',
  'RIA TRI ASTUTI',
  'SANTOSO',
  'SUGESTI',
  'SULIKAH',
  'SUNARNO',
  'SUPRIYANTO',
  'TALITHA NABILA',
  'TRI ERWAN YUNIARTO',
];

/** Pemetaan default header kolom PU di sheet DATA UKUR -> Nama PU & Posisi baku di OPNAME. */
export const DEFAULT_SPK_PEMETAAN_PU: SpkMappingItem[] = [
  { mentah: 'SULIKAH', standar: 'SULIKAH' },
  { mentah: 'FILZA', standar: 'NABILA A. FILZANI' },
  { mentah: 'FILSA', standar: 'NABILA A. FILZANI' },
  { mentah: 'NABILAH AMANINA FILZANI', standar: 'NABILA A. FILZANI' },
  { mentah: 'NOFI', standar: 'NOFI LAILI R' },
  { mentah: 'NOFI LAILI ROHMA', standar: 'NOFI LAILI R' },
  { mentah: 'SANTOSO', standar: 'SANTOSO' },
  { mentah: 'SUGESTI', standar: 'SUGESTI' },
  { mentah: 'SUGESTI RIANDANI', standar: 'SUGESTI' },
  { mentah: 'ULIL', standar: 'KHOLIL' },
  { mentah: 'KHOLIL', standar: 'KHOLIL' },
  { mentah: 'MOH. KHOMSUN KHOLILI', standar: 'KHOLIL' },
  { mentah: 'SUPRIYANTO', standar: 'SUPRIYANTO' },
  { mentah: 'DEDY', standar: 'DEDY SETIAWAN' },
  { mentah: 'DEDY SETIAWAN', standar: 'DEDY SETIAWAN' },
  { mentah: 'NUR AINIYAH', standar: 'NUR AINIYAH' },
  { mentah: 'AINI', standar: 'NUR AINIYAH' },
  { mentah: 'AYUS', standar: 'AYUSTIN' },
  { mentah: 'AYUSTIN', standar: 'AYUSTIN' },
  { mentah: 'TALITHA', standar: 'TALITHA NABILA' },
  { mentah: 'TALITHA NABILA', standar: 'TALITHA NABILA' },
  { mentah: 'SUNARNO', standar: 'SUNARNO' },
  { mentah: 'SUNAR', standar: 'SUNARNO' },
  { mentah: 'RIA TRI ASTUTI', standar: 'RIA TRI ASTUTI' },
  { mentah: 'RIA', standar: 'RIA TRI ASTUTI' },
  { mentah: 'TRI ERWAN YUNIARKO', standar: 'TRI ERWAN YUNIARTO' },
  { mentah: 'TRI ERWAN YUNIARTO', standar: 'TRI ERWAN YUNIARTO' },
  { mentah: 'ERWAN', standar: 'TRI ERWAN YUNIARTO' },
  { mentah: 'ABDUL SALAM ABADI', standar: 'ABDUL SALAM A.' },
  { mentah: 'SALAM', standar: 'ABDUL SALAM A.' },
  { mentah: 'FATONI', standar: 'FATONI' },
];

/** Pemetaan default JENIS KEGIATAN di sheet DATA UKUR -> PERMOHONAN baku di OPNAME. */
export const DEFAULT_SPK_PEMETAAN_PERMOHONAN: SpkMappingItem[] = [
  { mentah: 'PEMECAHAN BIDANG', standar: 'PEMECAHAN BIDANG' },
  {
    mentah: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
    standar: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
  },
  {
    mentah: 'PENGEKURAN DAN PEMETAAN KADASTRAL',
    standar: 'PENGUKURAN DAN PEMETAAN KADASTRAL',
  },
  { mentah: 'PENATAAN BATAS', standar: 'PENATAAN BATAS' },
  {
    mentah: 'PENGUKURAN ULANG DAN PEMETAAN KADASTRAL',
    standar: 'PENGUKURAN ULANG DAN PEMETAAN KADASTRAL',
  },
  { mentah: 'PEMISAHAN BIDANG', standar: 'PEMISAHAN BIDANG' },
  {
    mentah: 'PENDAFTARAN TANAH PERTAMA KALI PENEGASAN TANAH WAKAF',
    standar: 'WAKAF PERTAMA KALI',
  },
  { mentah: 'WARIS DENGAN PEMECAHAN', standar: 'WARIS DENGAN PEMECAHAN' },
  { mentah: 'PEMECAHAN BIDANG WARIS', standar: 'WARIS DENGAN PEMECAHAN' },
  { mentah: 'PENGEMBALIAN BATAS', standar: 'PENGEMBALIAN BATAS' },
  { mentah: 'PENGGABUNGAN BIDANG', standar: 'PENGGABUNGAN BIDANG' },
  { mentah: 'PEMECAHAN BIDANG WAKAF', standar: 'PEMECAHAN BIDANG WAKAF' },
  { mentah: 'PEMECAHAN WAKAF', standar: 'PEMECAHAN BIDANG WAKAF' },
  {
    mentah: 'PERMOHONAN SK',
    standar:
      'PENDAFTARAN TANAH PERTAMA KALI/ PEMBERIAN/ PENGAKUAN/ PENEGASAN HAK/ PENGESAHAN SK',
  },
];
