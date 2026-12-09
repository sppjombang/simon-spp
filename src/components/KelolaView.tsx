'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PinRowButton,
  StickyPinnedDock,
  type StickyPinnedItem,
} from '@/components/PinControls';
import { STATUS_STANDAR_LIST, UKURAN_HALAMAN } from '@/data/constants';
import {
  adalahStatusTuntas,
  adalahTanggalISOValid,
  cocokFilterVerifikasiKorsub,
  formatLabelStatus,
  formatTanggalTeks,
  gayaLencanaStatus,
  hitungRingkasanFilterKorsub,
  isoKeDdMmYyyy,
  normalisasiNamaTeks,
  parseInputTanggalFleksibel,
  teksLencanaPosisi,
  urutkanDaftarBerkas,
} from '@/lib/berkas-engine';
import { urutkanDenganPin, usePinDaftar } from '@/lib/pin-store';
import type {
  BerkasRecord,
  GoogleSheetConfig,
  KelolaTab,
  PemetaanStatus,
  UrutanBerkas,
} from '@/types/simon';

interface KelolaViewProps {
  daftarBerkas: BerkasRecord[];
  tabelPemetaanStatus: PemetaanStatus[];
  googleSheetConfig?: GoogleSheetConfig | null;
  pushingSheets?: boolean;
  kelolaTab: KelolaTab;
  kelolaKataKunci: string;
  kelolaStatus: string;
  kelolaNamaPU: string;
  kelolaNamaPG: string;
  kelolaVerifikasiKorsub: string;
  kelolaHalaman: number;
  onKembaliPantau: () => void;
  onSimpanSnapshotManual: () => void;
  onPushAllToSheets?: () => void;
  onBukaPengaturanSheets?: () => void;
  onEksporExcelKelola: (filtered: BerkasRecord[]) => void;
  onBukaModalForm: (idBerkas: string | null) => void;
  onSetKelolaTab: (tab: KelolaTab) => void;
  onUbahKataKunci: (val: string) => void;
  onUbahStatusFilter: (val: string) => void;
  onUbahNamaPUFilter: (val: string) => void;
  onUbahNamaPGFilter: (val: string) => void;
  onUbahVerifikasiKorsubFilter: (val: string) => void;
  onUbahHalaman: (delta: number) => void;
  onQuickUpdatePosisi: (idBerkas: string, posisiBaru: string) => void;
  onQuickUpdateTanggalPosisi: (idBerkas: string, iso: string) => void;
  onQuickUpdateKeterangan: (idBerkas: string, ket: string) => void;
  onBukaDatePicker: (
    anchorEl: HTMLElement,
    adalahToggle: boolean,
    presetIso: string,
    onCommit: (iso: string) => void
  ) => void;
  onScrollCloseDatePicker: () => void;
  onToast: (msg: string) => void;
}

function renderSelTanggalTeks(val: string | null | undefined) {
  if (!val) return <span className="text-slate-300">-</span>;
  if (adalahTanggalISOValid(val)) {
    return <span className="tabular-nums whitespace-nowrap">{formatTanggalTeks(val)}</span>;
  }
  return <span className="text-orange-600 dark:text-orange-400 font-semibold whitespace-nowrap">{val}</span>;
}

function KelolaDateControl({
  tglVal,
  onCommit,
  onBukaDatePicker,
  onToast,
}: {
  tglVal: string;
  onCommit: (iso: string) => void;
  onBukaDatePicker: (
    anchorEl: HTMLElement,
    adalahToggle: boolean,
    presetIso: string,
    onCommit: (iso: string) => void
  ) => void;
  onToast: (msg: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string>(tglVal ? isoKeDdMmYyyy(tglVal) : '');

  useEffect(() => {
    setDraft(tglVal ? isoKeDdMmYyyy(tglVal) : '');
  }, [tglVal]);

  const commitDraft = () => {
    const txt = draft.trim();
    if (!txt) {
      if (tglVal !== '') onCommit('');
      return;
    }
    const iso = parseInputTanggalFleksibel(txt);
    if (iso) {
      setDraft(isoKeDdMmYyyy(iso));
      onCommit(iso);
    } else {
      setDraft(tglVal ? isoKeDdMmYyyy(tglVal) : '');
      onToast('Format tanggal gunakan dd/mm/yyyy atau pilih lewat kalender.');
    }
  };

  return (
    <div
      ref={wrapRef}
      className="dp-field-wrap relative inline-flex items-center w-[134px] h-8 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 focus-within:border-brand-blue focus-within:bg-white dark:focus-within:bg-[#10172A] overflow-hidden transition-smooth"
    >
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        placeholder="dd/mm/yyyy"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitDraft();
          }
        }}
        onClick={() => {
          if (wrapRef.current) onBukaDatePicker(wrapRef.current, false, tglVal, onCommit);
        }}
        className="w-full h-full pl-2.5 pr-1 bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none tabular-nums"
      />
      <button
        type="button"
        onClick={() => {
          if (wrapRef.current) onBukaDatePicker(wrapRef.current, true, tglVal, onCommit);
        }}
        aria-label="Pilih Tanggal Posisi"
        title="Pilih Tanggal, Bulan & Tahun"
        className="h-full px-2 text-brand-blue hover:bg-blue-50 dark:hover:bg-blue-500/20 flex items-center justify-center shrink-0 transition-smooth"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="4" width="18" height="18" rx="2.5" />
          <path strokeLinecap="round" d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
    </div>
  );
}

function KelolaKeteranganInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (val: string) => void;
}) {
  const [draft, setDraft] = useState<string>(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleSave = () => {
    if (draft.trim() !== value.trim()) {
      onCommit(draft);
    }
  };

  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={handleSave}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleSave();
        }
      }}
      placeholder="Tambah keterangan..."
      className="w-full min-w-[140px] py-1.5 px-2.5 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue focus:bg-white dark:focus:bg-[#10172A]"
    />
  );
}

export default function KelolaView({
  daftarBerkas,
  tabelPemetaanStatus,
  googleSheetConfig = null,
  pushingSheets = false,
  kelolaTab,
  kelolaKataKunci,
  kelolaStatus,
  kelolaNamaPU,
  kelolaNamaPG,
  kelolaVerifikasiKorsub,
  kelolaHalaman,
  onKembaliPantau,
  onSimpanSnapshotManual,
  onPushAllToSheets,
  onBukaPengaturanSheets,
  onEksporExcelKelola,
  onBukaModalForm,
  onSetKelolaTab,
  onUbahKataKunci,
  onUbahStatusFilter,
  onUbahNamaPUFilter,
  onUbahNamaPGFilter,
  onUbahVerifikasiKorsubFilter,
  onUbahHalaman,
  onQuickUpdatePosisi,
  onQuickUpdateTanggalPosisi,
  onQuickUpdateKeterangan,
  onBukaDatePicker,
  onScrollCloseDatePicker,
  onToast,
}: KelolaViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [modeUrutKelola, setModeUrutKelola] = useState<UrutanBerkas>('DEFAULT');
  const [confirmPushSheets, setConfirmPushSheets] = useState(false);
  const { pinnedIds, isPinned, togglePin, clearPins } = usePinDaftar('berkas');

  // Kumpulkan daftar Nama PU (berkas ukur) & Nama PG yang tercantum di berkas OPNAME
  const jumlahPerPU = new Map<string, number>();
  const jumlahPerPG = new Map<string, number>();
  let jumlahTanpaPU = 0;
  let jumlahTanpaPG = 0;
  daftarBerkas.forEach((b) => {
    const adalahBerkasUkur = Boolean(b.noBerkasUkur || !b.nonUkur);
    const puNorm = normalisasiNamaTeks(b.namaPU || '');
    if (!puNorm) {
      jumlahTanpaPU += 1;
    } else if (adalahBerkasUkur) {
      jumlahPerPU.set(puNorm, (jumlahPerPU.get(puNorm) || 0) + 1);
    }

    const pgNorm = normalisasiNamaTeks(b.namaPG || '');
    if (!pgNorm) {
      jumlahTanpaPG += 1;
    } else {
      jumlahPerPG.set(pgNorm, (jumlahPerPG.get(pgNorm) || 0) + 1);
    }
  });
  const opsiNamaPU = Array.from(jumlahPerPU.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  const opsiNamaPG = Array.from(jumlahPerPG.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  const ringkasanKorsub = useMemo(
    () => hitungRingkasanFilterKorsub(daftarBerkas),
    [daftarBerkas]
  );

  const q = kelolaKataKunci.trim().toLowerCase();
  const hasil = daftarBerkas.filter((b) => {
    const cocokCari =
      !q ||
      b.berkas.toLowerCase().includes(q) ||
      String(b.noBerkasUkur || '').toLowerCase().includes(q) ||
      String(b.nonUkur || '').toLowerCase().includes(q) ||
      String(b.nama).toLowerCase().includes(q) ||
      String(b.namaPU || '').toLowerCase().includes(q) ||
      String(b.namaPG || '').toLowerCase().includes(q) ||
      String(b.desa || '').toLowerCase().includes(q) ||
      String(b.kecamatanAsli || '').toLowerCase().includes(q) ||
      String(b.kecamatan).toLowerCase().includes(q) ||
      String(b.keterangan || '').toLowerCase().includes(q);

    const cocokStatus = kelolaStatus === 'ALL' || b.statusStandar === kelolaStatus;

    const puNorm = normalisasiNamaTeks(b.namaPU || '');
    const adalahBerkasUkur = Boolean(b.noBerkasUkur || !b.nonUkur);
    const cocokPU =
      kelolaNamaPU === 'ALL'
        ? true
        : kelolaNamaPU === 'TANPA_PU'
        ? !puNorm
        : adalahBerkasUkur && puNorm === kelolaNamaPU;

    const pgNorm = normalisasiNamaTeks(b.namaPG || '');
    const cocokPG =
      kelolaNamaPG === 'ALL'
        ? true
        : kelolaNamaPG === 'TANPA_PG'
        ? !pgNorm
        : pgNorm === kelolaNamaPG;

    const cocokKorsub = cocokFilterVerifikasiKorsub(b, kelolaVerifikasiKorsub);

    let cocokTab = true;
    if (kelolaTab === 'AKTIF') cocokTab = !adalahStatusTuntas(b.statusStandar);
    else if (kelolaTab === 'JANGGAL') {
      cocokTab = b.tahunJanggal || b.tanggalJanggal || b.berkasGanda;
    }

    return cocokCari && cocokStatus && cocokPU && cocokPG && cocokKorsub && cocokTab;
  });

  // Ringkasan beban berkas saat filter Nama PU dan/atau Nama PG aktif
  const filterPuAktif = kelolaNamaPU !== 'ALL';
  const filterPgAktif = kelolaNamaPG !== 'ALL';
  const ringkasanPetugas =
    filterPuAktif || filterPgAktif
      ? (() => {
          const basis = daftarBerkas.filter((b) => {
            const puNorm = normalisasiNamaTeks(b.namaPU || '');
            const pgNorm = normalisasiNamaTeks(b.namaPG || '');
            const adalahBerkasUkur = Boolean(b.noBerkasUkur || !b.nonUkur);
            const okPU =
              kelolaNamaPU === 'ALL'
                ? true
                : kelolaNamaPU === 'TANPA_PU'
                ? !puNorm
                : adalahBerkasUkur && puNorm === kelolaNamaPU;
            const okPG =
              kelolaNamaPG === 'ALL'
                ? true
                : kelolaNamaPG === 'TANPA_PG'
                ? !pgNorm
                : pgNorm === kelolaNamaPG;
            return okPU && okPG;
          });
          const belumSetor = basis.filter((b) => !b.tglSetorPUISO).length;
          const belumSelesai = basis.filter((b) => !adalahStatusTuntas(b.statusStandar)).length;
          const selesai = basis.length - belumSelesai;
          return {
            total: basis.length,
            belumSetor,
            belumSelesai,
            selesai,
          };
        })()
      : null;

  const hasilTerurut = urutkanDenganPin(
    urutkanDaftarBerkas(hasil, modeUrutKelola),
    (b) => b.id,
    pinnedIds
  );

  const pinnedDockItems = useMemo<StickyPinnedItem[]>(
    () =>
      hasilTerurut
        .filter((b) => isPinned(b.id))
        .map((b) => ({
          id: b.id,
          judul: `${b.noBerkasUkur || b.nonUkur || b.berkas} — ${b.nama}`,
          subjudul: `${b.desa ? `${b.desa}, ` : ''}Kec. ${b.kecamatan}`,
          badgeText: teksLencanaPosisi(b),
          badgeClass: gayaLencanaStatus(b.statusStandar),
          onClick: () => onBukaModalForm(b.id),
        })),
    [hasilTerurut, isPinned, onBukaModalForm]
  );

  const totalHalaman = Math.max(1, Math.ceil(hasilTerurut.length / UKURAN_HALAMAN));
  const pageSafe = Math.min(Math.max(1, kelolaHalaman), totalHalaman);
  const mulai = (pageSafe - 1) * UKURAN_HALAMAN;
  const selesaiIdx = Math.min(mulai + UKURAN_HALAMAN, hasilTerurut.length);
  const irisan = hasilTerurut.slice(mulai, selesaiIdx);

  const posisiAktifMap = new Map<string, string>();
  daftarBerkas.forEach((b) => {
    const rawPos = String(b.posisiAsli || '').trim();
    const posNorm = normalisasiNamaTeks(rawPos);
    if (posNorm && !/^ALIH\s*MEDIA\b/i.test(posNorm) && !posisiAktifMap.has(posNorm)) {
      posisiAktifMap.set(posNorm, rawPos);
    }
    const pet = normalisasiNamaTeks(b.petugas || '');
    if (pet && pet !== '-' && !/^ALIH\s*MEDIA\b/i.test(pet) && !posisiAktifMap.has(pet)) {
      posisiAktifMap.set(pet, pet);
    }
  });
  tabelPemetaanStatus.forEach((m) => {
    const rawKode = String(m.kodeExcel || '').trim();
    const k = normalisasiNamaTeks(rawKode);
    if (k && !/^ALIH\s*MEDIA\b/i.test(k) && !posisiAktifMap.has(k)) {
      posisiAktifMap.set(k, rawKode);
    }
  });

  const getPosisiOptions = (nilaiSekarang: string) => {
    const mapOpsi = new Map(posisiAktifMap);
    const rawCurr = String(nilaiSekarang || '').trim();
    const currNorm = normalisasiNamaTeks(rawCurr);
    if (currNorm) {
      mapOpsi.set(currNorm, rawCurr);
    }
    return Array.from(mapOpsi.values()).sort((a, b) => a.localeCompare(b, 'id'));
  };

  const quickTabs: { id: KelolaTab; label: string }[] = [
    { id: 'ALL', label: 'Semua Berkas' },
    { id: 'AKTIF', label: 'Belum Selesai' },
    { id: 'JANGGAL', label: 'Perlu Cek (Janggal / Ganda)' },
  ];

  const handlePageDelta = (delta: number) => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
      scrollRef.current.scrollTop = 0;
    }
    onUbahHalaman(delta);
  };

  return (
    <div id="view-kelola" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3">
        <button
          type="button"
          onClick={onKembaliPantau}
          className="text-[13px] font-semibold text-brand-blue hover:underline flex items-center gap-1.5 w-fit"
        >
          <span>← Kembali ke Pantau Berkas</span>
        </button>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Pengganti Pengisian Manual Sheet OPNAME (15 Kolom Aktif)
        </span>
      </div>

      <section className="bg-white dark:bg-[#10172A] rounded-[20px] p-4 sm:p-6 shadow-card space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-[18px] font-bold text-slate-900 dark:text-slate-100">
                Dashboard Admin — Kelola Berkas OPNAME
              </h2>
              <span
                id="kelola-badge-jumlah"
                className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-brand-blue text-xs font-bold tabular-nums"
              >
                {`${hasil.length.toLocaleString('id-ID')} berkas`}
              </span>
            </div>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1">
              Struktur 15 kolom aktif mengikuti sheet <code>OPNAME</code> di Excel. Ubah langsung{' '}
              <strong>Posisi</strong>, <strong>Tgl Posisi</strong>, atau{' '}
              <strong>Keterangan</strong> di baris tabel, atau klik <strong>Edit</strong> /{' '}
              <strong>+ Tambah Berkas Baru</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSimpanSnapshotManual}
              className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth flex items-center justify-center"
            >
              Simpan Cadangan Versi
            </button>
            <button
              type="button"
              onClick={() => onEksporExcelKelola(hasil)}
              className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-smooth flex items-center justify-center"
            >
              Ekspor Excel OPNAME (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => onBukaModalForm(null)}
              className="h-10 px-4 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-bold shadow-blue-glow flex items-center justify-center gap-1.5 transition-smooth"
            >
              <span>+ Tambah Berkas Baru</span>
            </button>
          </div>
        </div>

        {googleSheetConfig?.mode === 'TWO_WAY_APPS_SCRIPT' && googleSheetConfig.appsScriptUrl && (
          <div
            id="kelola-sheets-sync-bar"
            className="p-3.5 rounded-2xl bg-emerald-50/75 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Google Sheets 2 Arah Aktif
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#10172A] border border-emerald-200 dark:border-emerald-400/30 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                  {googleSheetConfig.autoPushKelola !== false
                    ? 'Auto-Sync Kelola Berkas'
                    : 'Sinkron Manual'}
                </span>
              </div>
              {googleSheetConfig.terakhirKirim && (
                <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90">
                  {`Terakhir kirim: ${googleSheetConfig.terakhirKirim}`}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onPushAllToSheets &&
                (!confirmPushSheets ? (
                  <button
                    id="btn-kelola-push-sheets"
                    type="button"
                    onClick={() => setConfirmPushSheets(true)}
                    disabled={pushingSheets}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-55 text-white text-xs font-semibold transition-smooth"
                  >
                    {pushingSheets ? 'Mengirim ke Sheets...' : 'Kirim Semua ke Sheets'}
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      id="btn-kelola-confirm-push-sheets"
                      type="button"
                      onClick={() => {
                        setConfirmPushSheets(false);
                        onPushAllToSheets();
                      }}
                      disabled={pushingSheets}
                      className="h-9 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-smooth"
                    >
                      Yakin Kirim Semua?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPushSheets(false)}
                      className="h-9 px-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Batal
                    </button>
                  </div>
                ))}
              {onBukaPengaturanSheets && (
                <button
                  type="button"
                  onClick={onBukaPengaturanSheets}
                  className="h-9 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth"
                >
                  Atur Koneksi
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2" id="kelola-quick-tabs">
            {quickTabs.map((t) => {
              const aktif = kelolaTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSetKelolaTab(t.id)}
                  id={`ktab-${t.id}`}
                  className={
                    aktif
                      ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-blue text-white transition-smooth inline-flex items-center gap-1.5'
                      : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#F7F9FC] dark:bg-[#162038] text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-800 transition-smooth inline-flex items-center gap-1.5'
                  }
                >
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full xl:w-auto">
            <div className="relative flex items-center w-full sm:w-64 h-10 bg-[#F7F9FC] dark:bg-[#162038] rounded-xl px-3 border border-slate-200/70 dark:border-slate-700/60 focus-within:border-brand-blue focus-within:bg-white dark:focus-within:bg-[#10172A] transition-smooth">
              <svg
                className="w-4 h-4 text-slate-400 mr-2 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
              <input
                id="kelola-search-input"
                type="text"
                value={kelolaKataKunci}
                onChange={(e) => onUbahKataKunci(e.target.value)}
                placeholder="Cari no berkas, nama, desa..."
                className="w-full bg-transparent text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 focus:outline-none"
              />
            </div>

            <select
              id="kelola-filter-pu"
              value={kelolaNamaPU}
              onChange={(e) => onUbahNamaPUFilter(e.target.value)}
              aria-label="Filter Berdasarkan Nama PU"
              className="select-clean w-full sm:w-auto sm:max-w-[205px] py-2 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 text-xs leading-4 font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue cursor-pointer"
            >
              <option value="ALL">Semua Nama PU</option>
              {opsiNamaPU.map(([namaPu, jumlah]) => (
                <option key={namaPu} value={namaPu}>
                  {`${namaPu} (${jumlah.toLocaleString('id-ID')})`}
                </option>
              ))}
              {jumlahTanpaPU > 0 && (
                <option value="TANPA_PU">
                  {`Belum Ada Nama PU (${jumlahTanpaPU.toLocaleString('id-ID')})`}
                </option>
              )}
            </select>

            <select
              id="kelola-filter-pg"
              value={kelolaNamaPG}
              onChange={(e) => onUbahNamaPGFilter(e.target.value)}
              aria-label="Filter Berdasarkan Nama PG"
              className="select-clean w-full sm:w-auto sm:max-w-[205px] py-2 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 text-xs leading-4 font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue cursor-pointer"
            >
              <option value="ALL">Semua Nama PG</option>
              {opsiNamaPG.map(([namaPg, jumlah]) => (
                <option key={namaPg} value={namaPg}>
                  {`${namaPg} (${jumlah.toLocaleString('id-ID')})`}
                </option>
              ))}
              {jumlahTanpaPG > 0 && (
                <option value="TANPA_PG">
                  {`Belum Ada Nama PG (${jumlahTanpaPG.toLocaleString('id-ID')})`}
                </option>
              )}
            </select>

            <select
              id="kelola-filter-korsub"
              value={kelolaVerifikasiKorsub}
              onChange={(e) => onUbahVerifikasiKorsubFilter(e.target.value)}
              aria-label="Filter Berdasarkan Verifikasi KORSUB"
              className="select-clean w-full sm:w-auto sm:max-w-[235px] py-2 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 text-xs leading-4 font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue cursor-pointer"
            >
              <option value="ALL">Semua Verifikasi KORSUB</option>
              <option value="TEMATIK">
                {`Korsub Tematik (${ringkasanKorsub.tematik.toLocaleString('id-ID')})`}
              </option>
              <option value="SURVEI">
                {`Korsub Survei (${ringkasanKorsub.survei.toLocaleString('id-ID')})`}
              </option>
            </select>

            <select
              id="kelola-filter-status"
              value={kelolaStatus}
              onChange={(e) => onUbahStatusFilter(e.target.value)}
              aria-label="Filter Status Lembar Kerja"
              className="select-clean w-full sm:w-auto py-2 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 text-xs leading-4 font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              {STATUS_STANDAR_LIST.map((st) => (
                <option key={st} value={st}>
                  {formatLabelStatus(st)}
                </option>
              ))}
            </select>

            <select
              id="kelola-urutan"
              value={modeUrutKelola}
              onChange={(e) => setModeUrutKelola(e.target.value as UrutanBerkas)}
              aria-label="Urutkan Lembar Kerja"
              className="select-clean w-full sm:w-auto py-2 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 text-xs leading-4 font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-brand-blue cursor-pointer"
            >
              <option value="DEFAULT">Urutan Bawaan</option>
              <option value="TERLAMA_POSISI">Terlama Tertahan</option>
              <option value="TGL_POSISI_TERBARU">Tgl Posisi Terbaru</option>
              <option value="TGL_SPK_TERLAMA">Tgl SPK Terlama</option>
              <option value="NO_BERKAS_ASC">No. Berkas Ukur (A–Z)</option>
              <option value="NO_BERKAS_DESC">No. Berkas Ukur (Z–A)</option>
            </select>
          </div>
        </div>

        {ringkasanPetugas && (
          <div
            id="kelola-ringkasan-pu"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-50/70 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-400/30 text-xs"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {filterPuAktif && (
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {'PU: '}
                  <span className="text-brand-blue">
                    {kelolaNamaPU === 'TANPA_PU' ? 'Belum Ada Nama PU' : kelolaNamaPU}
                  </span>
                </span>
              )}
              {filterPgAktif && (
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {'PG: '}
                  <span className="text-brand-blue">
                    {kelolaNamaPG === 'TANPA_PG' ? 'Belum Ada Nama PG' : kelolaNamaPG}
                  </span>
                </span>
              )}
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                Total Berkas:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {ringkasanPetugas.total.toLocaleString('id-ID')}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                Belum Setor PU:{' '}
                <strong className="text-amber-700 dark:text-amber-300">
                  {ringkasanPetugas.belumSetor.toLocaleString('id-ID')}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                Belum Selesai:{' '}
                <strong className="text-brand-blue">
                  {ringkasanPetugas.belumSelesai.toLocaleString('id-ID')}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                Selesai:{' '}
                <strong className="text-emerald-700 dark:text-emerald-300">
                  {ringkasanPetugas.selesai.toLocaleString('id-ID')}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onUbahNamaPUFilter('ALL');
                onUbahNamaPGFilter('ALL');
              }}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#10172A] hover:bg-slate-50 dark:hover:bg-white/5 border border-blue-200 dark:border-blue-400/30 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 transition-smooth"
            >
              Reset Filter PU / PG
            </button>
          </div>
        )}

        <StickyPinnedDock
          id="kelola-sticky-pinned"
          items={pinnedDockItems}
          judul="Berkas Disematkan"
          variant="sticky-page"
          onUnpin={togglePin}
          onClearAll={clearPins}
        />

        <div
          ref={scrollRef}
          id="kelola-table-scroll"
          onScroll={onScrollCloseDatePicker}
          className="overflow-auto max-h-[68vh] sm:max-h-[72vh] border border-slate-200/80 dark:border-slate-700/60 rounded-2xl bg-white dark:bg-[#10172A]"
        >
          <table className="w-full text-left border-collapse table-freeze-header">
            <thead id="thead-kelola">
              <tr className="bg-[#F7F9FC] dark:bg-[#162038] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap">
                <th
                  scope="col"
                  className="py-3 px-3 min-w-[156px] align-middle sticky-col-left bg-[#F7F9FC] dark:bg-[#162038] border-b border-r border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-300"
                >
                  No. Berkas Ukur
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  NAMA PEMOHON
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  DESA
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  KECAMATAN
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  JENIS PERMOHONAN
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Nama PU
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Tanggal SPK
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  TGL Setor PU
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Nama PG &amp; Entry SU
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Korsub Tematik
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Korsub Survei
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Kasi
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  Posisi (Ubah Cepat)
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  TANGGAL POSISI
                </th>
                <th scope="col" className="py-3 px-3 align-middle border-b border-slate-200 dark:border-slate-700/70">
                  KETERANGAN
                </th>
                <th
                  scope="col"
                  className="py-3 px-3 align-middle sticky-col-right bg-[#F7F9FC] dark:bg-[#162038] border-l border-b border-slate-200 dark:border-slate-700/70 text-right"
                >
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody id="tbody-kelola" className="divide-y divide-slate-100 dark:divide-slate-800 text-[12.5px] text-slate-800 dark:text-slate-100">
              {hasil.length === 0 ? (
                <tr>
                  <td
                    colSpan={16}
                    className="py-10 text-center text-slate-500 dark:text-slate-400 font-medium"
                  >
                    Tidak ada berkas yang cocok. Gunakan tombol{' '}
                    <strong>+ Tambah Berkas Baru</strong> untuk menginput berkas baru.
                  </td>
                </tr>
              ) : (
                irisan.map((b) => {
                  const badgeClass = gayaLencanaStatus(b.statusStandar);
                  const tglVal = adalahTanggalISOValid(b.tanggalPosisiISO)
                    ? b.tanggalPosisiISO
                    : '';
                  const posisiNow = String(b.posisiAsli || '').trim();
                  const opsiPosisi = getPosisiOptions(b.posisiAsli);

                  const kontrolPosisi = (
                    <div className="space-y-1 min-w-[155px]">
                      <select
                        value={posisiNow}
                        onChange={(e) => onQuickUpdatePosisi(b.id, e.target.value)}
                        className="select-clean w-full py-1.5 px-2.5 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue cursor-pointer"
                      >
                        <option value="">(Kosong)</option>
                        {opsiPosisi.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}
                      >
                        {formatLabelStatus(b.statusStandar)}
                      </span>
                    </div>
                  );

                  const kontrolTgl = (
                    <KelolaDateControl
                      tglVal={tglVal}
                      onCommit={(iso) => onQuickUpdateTanggalPosisi(b.id, iso)}
                      onBukaDatePicker={onBukaDatePicker}
                      onToast={onToast}
                    />
                  );

                  const kontrolKet = (
                    <KelolaKeteranganInput
                      value={b.keterangan || ''}
                      onCommit={(ket) => onQuickUpdateKeterangan(b.id, ket)}
                    />
                  );

                  const noBerkasTampil = b.noBerkasUkur || b.nonUkur || b.berkas;
                  const disematkan = isPinned(b.id);
                  const rowBgClass = disematkan
                    ? 'bg-amber-50/75 dark:bg-amber-500/15 hover:bg-amber-100/60 dark:hover:bg-amber-500/25'
                    : 'hover:bg-blue-50/25 dark:hover:bg-blue-500/10';
                  const stickyBgClass = disematkan
                    ? 'bg-[#FFFBEB] dark:bg-[#231D10] group-hover:bg-[#FEF3C7] dark:group-hover:bg-[#2D2412]'
                    : 'bg-white dark:bg-[#10172A] group-hover:bg-[#F7FAFF] dark:group-hover:bg-[#152038]';

                  return (
                    <tr
                      key={b.id}
                      data-pinned-row={disematkan ? 'true' : undefined}
                      className={`group transition-smooth ${rowBgClass}`}
                    >
                      <td
                        className={`py-2.5 px-3 min-w-[156px] sticky-col-left border-r border-slate-100 dark:border-slate-800 font-bold ${stickyBgClass} ${
                          b.tahunJanggal ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'
                        } tabular-nums whitespace-nowrap`}
                      >
                        <div className="flex items-center gap-1.5">
                          <PinRowButton
                            pinned={disematkan}
                            itemKey={b.id}
                            label={noBerkasTampil}
                            size="xs"
                            onToggle={() => togglePin(b.id)}
                          />
                          <span>{noBerkasTampil}</span>
                          {b.tahunJanggal && (
                            <span
                              className="text-[10px] text-amber-600 dark:text-amber-400 font-bold"
                              title="Tahun Janggal"
                            >
                              ●
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 min-w-[180px]">
                        {b.nama}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{b.desa || '-'}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{b.kecamatanAsli || b.kecamatan}</td>
                      <td className="py-2.5 px-3 min-w-[190px] max-w-xs">
                        <span className="line-clamp-2">{b.permohonan}</span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{b.namaPU || '-'}</td>
                      <td className="py-2.5 px-3">{renderSelTanggalTeks(b.tglSPKISO)}</td>
                      <td className="py-2.5 px-3">{renderSelTanggalTeks(b.tglSetorPUISO)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{b.namaPG || '-'}</td>
                      <td className="py-2.5 px-3">{renderSelTanggalTeks(b.korsubTematikISO)}</td>
                      <td className="py-2.5 px-3">{renderSelTanggalTeks(b.korsubSurveiISO)}</td>
                      <td className="py-2.5 px-3">{renderSelTanggalTeks(b.kasiISO)}</td>
                      <td className="py-2.5 px-3 align-top">{kontrolPosisi}</td>
                      <td className="py-2.5 px-3 align-top">{kontrolTgl}</td>
                      <td className="py-2.5 px-3 align-top">{kontrolKet}</td>
                      <td
                        className={`py-2.5 px-3 sticky-col-right border-l border-slate-100 dark:border-slate-800 text-right whitespace-nowrap ${stickyBgClass}`}
                      >
                        <button
                          type="button"
                          onClick={() => onBukaModalForm(b.id)}
                          className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-brand-blue text-brand-blue hover:text-white text-xs font-bold transition-smooth"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {hasil.length > UKURAN_HALAMAN && (
          <div
            id="kelola-pagination-bar"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs text-slate-600 dark:text-slate-300"
          >
            <p id="kelola-pagination-info" className="font-medium tabular-nums text-center sm:text-left">
              {`Menampilkan ${(mulai + 1).toLocaleString('id-ID')}–${selesaiIdx.toLocaleString(
                'id-ID'
              )} dari ${hasil.length.toLocaleString('id-ID')} berkas`}
            </p>
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
              <button
                type="button"
                id="btn-kelola-prev"
                onClick={() => handlePageDelta(-1)}
                disabled={pageSafe <= 1}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
              >
                ← Sebelumnya
              </button>
              <span
                id="kelola-page-label"
                className="px-3 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] font-bold text-slate-800 dark:text-slate-100 tabular-nums"
              >
                {`${pageSafe} / ${totalHalaman}`}
              </span>
              <button
                type="button"
                id="btn-kelola-next"
                onClick={() => handlePageDelta(1)}
                disabled={pageSafe >= totalHalaman}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-smooth"
              >
                Berikutnya →
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
