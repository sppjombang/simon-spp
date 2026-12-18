'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import PosisiChipSelect from '@/components/PosisiChipSelect';
import {
  adalahTanggalISOValid,
  AturanPemetaanContext,
  bersihkanNilaiExcel,
  formatLabelStatus,
  gayaLencanaStatus,
  isoKeDdMmYyyy,
  normalisasiNamaTeks,
  parseInputTanggalFleksibel,
  petakanPosisiKeStatus,
  tanggalHariIniISO,
} from '@/lib/berkas-engine';
import type { BerkasRecord } from '@/types/simon';

interface BerkasFormModalProps {
  open: boolean;
  editingBerkasId: string | null;
  daftarBerkas: BerkasRecord[];
  aturanCtx: AturanPemetaanContext;
  opsiPosisi?: string[];
  onTutup: () => void;
  onPindahEdit: (id: string) => void;
  onSimpan: (
    payload: {
      noBerkas: string;
      tahun: string;
      noBerkasUkur: string;
      nonUkur: string;
      nama: string;
      desa: string;
      kecamatanAsli: string;
      permohonan: string;
      namaPU: string;
      tglSPKISO: string;
      tglSetorPUISO: string;
      namaPG: string;
      korsubTematikISO: string;
      korsubSurveiISO: string;
      kasiISO: string;
      posisiAsli: string;
      tanggalPosisiISO: string;
      keterangan: string;
    },
    tambahLagi: boolean
  ) => Promise<boolean>;
  onHapusBerkas: (id: string) => void;
  onBukaDatePicker: (
    targetId: string,
    anchorEl: HTMLElement,
    adalahToggle: boolean,
    currentIso: string,
    onCommit: (iso: string) => void
  ) => void;
  onSyncOpenDatePicker: (targetId: string, iso: string) => void;
  onScrollCloseDatePicker: () => void;
  onToast: (msg: string) => void;
}

function FormDateField({
  idInput,
  label,
  isoValue,
  onIsoChange,
  onBukaDatePicker,
  onSyncOpenDatePicker,
  noteText,
}: {
  idInput: string;
  label: string;
  isoValue: string;
  onIsoChange: (iso: string) => void;
  onBukaDatePicker: (
    targetId: string,
    anchorEl: HTMLElement,
    adalahToggle: boolean,
    currentIso: string,
    onCommit: (iso: string) => void
  ) => void;
  onSyncOpenDatePicker: (targetId: string, iso: string) => void;
  noteText?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [disp, setDisp] = useState<string>(isoKeDdMmYyyy(isoValue));

  useEffect(() => {
    setDisp(isoKeDdMmYyyy(isoValue));
  }, [isoValue]);

  const handleKetik = (teks: string) => {
    setDisp(teks);
    const bersih = teks.trim();
    if (!bersih) {
      onIsoChange('');
      return;
    }
    const iso = parseInputTanggalFleksibel(bersih);
    if (iso) {
      onIsoChange(iso);
      onSyncOpenDatePicker(idInput, iso);
    }
  };

  const handleHariIni = () => {
    const today = tanggalHariIniISO();
    onIsoChange(today);
    setDisp(isoKeDdMmYyyy(today));
    onSyncOpenDatePicker(idInput, today);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label htmlFor={`${idInput}-disp`} className="font-bold text-slate-600 dark:text-slate-300">
          {label}
        </label>
        <button
          type="button"
          onClick={handleHariIni}
          className="text-[10.5px] font-bold text-brand-blue hover:underline"
        >
          Hari Ini
        </button>
      </div>
      <div
        ref={wrapRef}
        className="dp-field-wrap relative flex items-center w-full h-10 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 focus-within:border-brand-blue focus-within:ring-2 focus-within:ring-brand-blue/10 overflow-hidden transition-smooth"
      >
        <input
          id={`${idInput}-disp`}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          value={disp}
          onChange={(e) => handleKetik(e.target.value)}
          onBlur={() => setDisp(isoKeDdMmYyyy(isoValue))}
          onClick={() => {
            if (wrapRef.current) {
              onBukaDatePicker(idInput, wrapRef.current, false, isoValue, (iso) => {
                onIsoChange(iso);
                setDisp(isoKeDdMmYyyy(iso));
              });
            }
          }}
          className="w-full h-full pl-3 pr-1 bg-transparent font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none tabular-nums"
        />
        <button
          type="button"
          onClick={() => {
            if (wrapRef.current) {
              onBukaDatePicker(idInput, wrapRef.current, true, isoValue, (iso) => {
                onIsoChange(iso);
                setDisp(isoKeDdMmYyyy(iso));
              });
            }
          }}
          aria-label={`Pilih ${label}`}
          title="Pilih Tanggal, Bulan & Tahun"
          className="h-full px-2.5 text-brand-blue hover:bg-blue-50 dark:hover:bg-blue-500/20 flex items-center justify-center shrink-0 transition-smooth"
        >
          <svg
            className="w-4 h-4"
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
      {noteText && (
        <p id="f-note-tgl-spk" className="text-[10.5px] text-orange-600 dark:text-orange-400 mt-0.5">
          {noteText}
        </p>
      )}
    </div>
  );
}

export default function BerkasFormModal({
  open,
  editingBerkasId,
  daftarBerkas,
  aturanCtx,
  opsiPosisi = [],
  onTutup,
  onPindahEdit,
  onSimpan,
  onHapusBerkas,
  onBukaDatePicker,
  onSyncOpenDatePicker,
  onScrollCloseDatePicker,
  onToast,
}: BerkasFormModalProps) {
  const noBerkasInputRef = useRef<HTMLInputElement>(null);
  const initKeyRef = useRef<string | null>(null);

  const [noBerkas, setNoBerkas] = useState('');
  const [tahun, setTahun] = useState(String(new Date().getFullYear()));
  const [noBerkasUkur, setNoBerkasUkur] = useState('');
  const [nonUkur, setNonUkur] = useState('');
  const [nama, setNama] = useState('');
  const [desa, setDesa] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [permohonan, setPermohonan] = useState('');
  const [namaPU, setNamaPU] = useState('');
  const [tglSPKISO, setTglSPKISO] = useState('');
  const [tglSetorPUISO, setTglSetorPUISO] = useState('');
  const [namaPG, setNamaPG] = useState('');
  const [korsubTematikISO, setKorsubTematikISO] = useState('');
  const [korsubSurveiISO, setKorsubSurveiISO] = useState('');
  const [kasiISO, setKasiISO] = useState('');
  const [posisi, setPosisi] = useState('LOKET');
  const [tglPosisiISO, setTglPosisiISO] = useState(tanggalHariIniISO());
  const [keterangan, setKeterangan] = useState('');
  const [noteSpk, setNoteSpk] = useState('');
  const [konfirmasiHapus, setKonfirmasiHapus] = useState(false);
  const [saving, setSaving] = useState(false);
  const rawDateFallbackRef = useRef<{
    tglSPKISO: string;
    tglSetorPUISO: string;
    korsubTematikISO: string;
    korsubSurveiISO: string;
    kasiISO: string;
    tanggalPosisiISO: string;
  }>({
    tglSPKISO: '',
    tglSetorPUISO: '',
    korsubTematikISO: '',
    korsubSurveiISO: '',
    kasiISO: '',
    tanggalPosisiISO: '',
  });

  const adalahEdit = Boolean(editingBerkasId);

  useEffect(() => {
    if (!open) {
      initKeyRef.current = null;
      setSaving(false);
      return;
    }
    const initKey = `${editingBerkasId ?? 'NEW'}`;
    if (initKeyRef.current === initKey) return;
    initKeyRef.current = initKey;

    setKonfirmasiHapus(false);
    const b = editingBerkasId ? daftarBerkas.find((item) => item.id === editingBerkasId) : null;
    if (b) {
      setNoBerkas(b.noBerkas || '');
      setTahun(b.tahun || '');
      setNoBerkasUkur(b.noBerkasUkur || '');
      setNonUkur(b.nonUkur || '');
      setNama(b.nama || '');
      setDesa(b.desa || '');
      setKecamatan(b.kecamatanAsli || (b.kecamatan === '-' ? '' : b.kecamatan) || '');
      setPermohonan(b.permohonan === '-' ? '' : b.permohonan || '');
      setNamaPU(b.namaPU || '');
      rawDateFallbackRef.current = {
        tglSPKISO: b.tglSPKISO && !adalahTanggalISOValid(b.tglSPKISO) ? b.tglSPKISO : '',
        tglSetorPUISO:
          b.tglSetorPUISO && !adalahTanggalISOValid(b.tglSetorPUISO) ? b.tglSetorPUISO : '',
        korsubTematikISO:
          b.korsubTematikISO && !adalahTanggalISOValid(b.korsubTematikISO)
            ? b.korsubTematikISO
            : '',
        korsubSurveiISO:
          b.korsubSurveiISO && !adalahTanggalISOValid(b.korsubSurveiISO)
            ? b.korsubSurveiISO
            : '',
        kasiISO: b.kasiISO && !adalahTanggalISOValid(b.kasiISO) ? b.kasiISO : '',
        tanggalPosisiISO:
          b.tanggalPosisiISO && !adalahTanggalISOValid(b.tanggalPosisiISO)
            ? b.tanggalPosisiISO
            : '',
      };
      setTglSPKISO(adalahTanggalISOValid(b.tglSPKISO) ? b.tglSPKISO : '');
      setTglSetorPUISO(adalahTanggalISOValid(b.tglSetorPUISO) ? b.tglSetorPUISO : '');
      setNamaPG(b.namaPG || '');
      setKorsubTematikISO(adalahTanggalISOValid(b.korsubTematikISO) ? b.korsubTematikISO : '');
      setKorsubSurveiISO(adalahTanggalISOValid(b.korsubSurveiISO) ? b.korsubSurveiISO : '');
      setKasiISO(adalahTanggalISOValid(b.kasiISO) ? b.kasiISO : '');
      setPosisi(String(b.posisiAsli || '').trim());
      setTglPosisiISO(adalahTanggalISOValid(b.tanggalPosisiISO) ? b.tanggalPosisiISO : '');
      setKeterangan(b.keterangan || '');
      if (b.tglSPKISO && !adalahTanggalISOValid(b.tglSPKISO)) {
        setNoteSpk(`Nilai lama janggal: ${b.tglSPKISO}`);
      } else {
        setNoteSpk('');
      }
    } else {
      setNoBerkas('');
      setTahun(String(new Date().getFullYear()));
      setNoBerkasUkur('');
      setNonUkur('');
      setNama('');
      setDesa('');
      setKecamatan('');
      setPermohonan('');
      setNamaPU('');
      rawDateFallbackRef.current = {
        tglSPKISO: '',
        tglSetorPUISO: '',
        korsubTematikISO: '',
        korsubSurveiISO: '',
        kasiISO: '',
        tanggalPosisiISO: '',
      };
      setTglSPKISO('');
      setTglSetorPUISO('');
      setNamaPG('');
      setKorsubTematikISO('');
      setKorsubSurveiISO('');
      setKasiISO('');
      setPosisi('LOKET');
      setTglPosisiISO(tanggalHariIniISO());
      setKeterangan('');
      setNoteSpk('');
    }
  }, [open, editingBerkasId, daftarBerkas]);

  const daftarOpsiPosisi = useMemo(() => {
    const mapOpsi = new Map<string, string>();
    opsiPosisi.forEach((raw) => {
      const clean = String(raw || '').trim();
      const norm = normalisasiNamaTeks(clean);
      if (norm && !mapOpsi.has(norm)) {
        mapOpsi.set(norm, clean);
      }
    });
    const rawCurr = String(posisi || '').trim();
    const currNorm = normalisasiNamaTeks(rawCurr);
    if (currNorm) {
      mapOpsi.set(currNorm, rawCurr);
    }
    return Array.from(mapOpsi.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [opsiPosisi, posisi]);

  if (!open) return null;

  const bEdit = editingBerkasId ? daftarBerkas.find((item) => item.id === editingBerkasId) : null;
  const noClean = bersihkanNilaiExcel(noBerkas);
  const thClean = bersihkanNilaiExcel(tahun);
  const previewNomor = noClean || thClean ? `${noClean || '?'}/${thClean || '?'}` : 'Baru';

  const bentrok =
    noClean && thClean
      ? daftarBerkas.find(
          (b) =>
            b.id !== editingBerkasId &&
            bersihkanNilaiExcel(b.noBerkas) === noClean &&
            bersihkanNilaiExcel(b.tahun) === thClean
        )
      : undefined;

  const pem = petakanPosisiKeStatus(
    posisi,
    permohonan.trim() ? permohonan : undefined,
    aturanCtx
  );
  const previewStatusLabel =
    pem.statusStandar === 'Diproses SPP'
      ? `Status: Proses SPP (${pem.petugas})`
      : `Status: ${formatLabelStatus(pem.statusStandar)}`;

  const submitForm = async (e: React.FormEvent | null, tambahLagi: boolean) => {
    if (e) e.preventDefault();
    if (saving) return;
    const noB = bersihkanNilaiExcel(noBerkas);
    const th = bersihkanNilaiExcel(tahun);
    const nm = bersihkanNilaiExcel(nama);
    const perm = bersihkanNilaiExcel(permohonan);

    if (!noB || !th || !nm || !perm) {
      onToast('Lengkapi field wajib: NO BERKAS, TAHUN, NAMA PEMOHON, dan JENIS PERMOHONAN.');
      return;
    }

    if (bentrok) {
      onToast(`Berkas ${noB}/${th} sudah terdaftar. Gunakan tombol Edit agar tidak duplikat.`);
      return;
    }

    const kecSimpan = bersihkanNilaiExcel(kecamatan);
    const thSimpan = th;
    const rawFallback = rawDateFallbackRef.current;

    setSaving(true);
    let ok = false;
    try {
      ok = await onSimpan(
        {
          noBerkas: noB,
          tahun: th,
          noBerkasUkur: bersihkanNilaiExcel(noBerkasUkur),
          nonUkur: bersihkanNilaiExcel(nonUkur),
          nama: nm,
          desa: bersihkanNilaiExcel(desa),
          kecamatanAsli: kecSimpan,
          permohonan: perm,
          namaPU: bersihkanNilaiExcel(namaPU),
          tglSPKISO: tglSPKISO || rawFallback.tglSPKISO,
          tglSetorPUISO: tglSetorPUISO || rawFallback.tglSetorPUISO,
          namaPG: bersihkanNilaiExcel(namaPG),
          korsubTematikISO: korsubTematikISO || rawFallback.korsubTematikISO,
          korsubSurveiISO: korsubSurveiISO || rawFallback.korsubSurveiISO,
          kasiISO: kasiISO || rawFallback.kasiISO,
          posisiAsli: bersihkanNilaiExcel(posisi),
          tanggalPosisiISO: tglPosisiISO || rawFallback.tanggalPosisiISO,
          keterangan: keterangan.trim(),
        },
        tambahLagi
      );
    } finally {
      setSaving(false);
    }

    if (ok && tambahLagi && !editingBerkasId) {
      setNoBerkas('');
      setTahun(thSimpan);
      setNoBerkasUkur('');
      setNonUkur('');
      setNama('');
      setDesa('');
      setKecamatan(kecSimpan);
      setPermohonan('');
      setNamaPU('');
      rawDateFallbackRef.current = {
        tglSPKISO: '',
        tglSetorPUISO: '',
        korsubTematikISO: '',
        korsubSurveiISO: '',
        kasiISO: '',
        tanggalPosisiISO: '',
      };
      setTglSPKISO('');
      setTglSetorPUISO('');
      setNamaPG('');
      setKorsubTematikISO('');
      setKorsubSurveiISO('');
      setKasiISO('');
      setPosisi('LOKET');
      setTglPosisiISO(tanggalHariIniISO());
      setKeterangan('');
      setNoteSpk('');
      setTimeout(() => noBerkasInputRef.current?.focus(), 0);
    }
  };

  return (
    <div
      id="modal-form-berkas"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-form-title"
      className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#10172A] rounded-[24px] shadow-2xl border border-slate-100 dark:border-slate-800 flex flex-col max-h-[92vh]">
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 sm:gap-4 bg-[#F7F9FC] dark:bg-[#162038] rounded-t-[24px]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">
              Formulir Pengisian OPNAME
            </span>
            <div className="flex items-center gap-2.5 mt-0.5">
              <h3 id="modal-form-title" className="text-[18px] font-extrabold text-slate-900 dark:text-slate-100">
                {adalahEdit && bEdit ? `Edit Berkas ${bEdit.berkas}` : 'Tambah Berkas Baru'}
              </h3>
              <span
                id="modal-berkas-preview"
                className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-brand-blue text-xs font-bold tabular-nums"
              >
                {previewNomor}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onTutup}
            className="w-9 h-9 rounded-xl bg-white dark:bg-[#10172A] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/70 flex items-center justify-center text-slate-600 dark:text-slate-300"
            aria-label="Tutup Form"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form
          id="form-berkas-opname"
          noValidate
          onScroll={onScrollCloseDatePicker}
          onSubmit={(e) => submitForm(e, false)}
          className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6 text-xs"
        >
          {bentrok && (
            <div
              id="form-duplikat-alert"
              className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <p className="font-bold text-xs">Nomor Berkas Sudah Terdaftar!</p>
                <p id="form-duplikat-text" className="text-[11.5px] mt-0.5">
                  {`Berkas ${bentrok.berkas} sudah ada atas nama ${bentrok.nama} (Status: ${formatLabelStatus(
                    bentrok.statusStandar
                  )}).`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onPindahEdit(bentrok.id)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shrink-0"
              >
                Edit Berkas Ini Saja
              </button>
            </div>
          )}

          {/* Bagian 1 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-3.5">
            <h4 className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
              1. Identitas Berkas &amp; Nama Pemohon
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label htmlFor="f-no-berkas" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  NO BERKAS *
                </label>
                <input
                  ref={noBerkasInputRef}
                  id="f-no-berkas"
                  type="text"
                  required
                  value={noBerkas}
                  onChange={(e) => setNoBerkas(e.target.value)}
                  placeholder="Contoh: 78561"
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="f-tahun" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  TAHUN *
                </label>
                <input
                  id="f-tahun"
                  type="text"
                  required
                  value={tahun}
                  onChange={(e) => setTahun(e.target.value)}
                  placeholder="2026"
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
              <div className="sm:col-span-5">
                <label htmlFor="f-nama" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  NAMA PEMOHON *
                </label>
                <input
                  id="f-nama"
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Nama lengkap pemohon..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
              <div className="sm:col-span-6">
                <label htmlFor="f-no-berkas-ukur" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  No Berkas Ukur
                </label>
                <input
                  id="f-no-berkas-ukur"
                  type="text"
                  value={noBerkasUkur}
                  onChange={(e) => setNoBerkasUkur(e.target.value)}
                  placeholder="Kosongkan jika belum ada..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue tabular-nums"
                />
              </div>
              <div className="sm:col-span-6">
                <label htmlFor="f-non-ukur" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Non Ukur
                </label>
                <input
                  id="f-non-ukur"
                  type="text"
                  value={nonUkur}
                  onChange={(e) => setNonUkur(e.target.value)}
                  placeholder="Kosongkan jika belum ada..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue tabular-nums"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="f-desa" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  DESA
                </label>
                <input
                  id="f-desa"
                  type="text"
                  value={desa}
                  onChange={(e) => setDesa(e.target.value)}
                  placeholder="Nama desa..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="f-kecamatan" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  KECAMATAN
                </label>
                <input
                  id="f-kecamatan"
                  list="dl-kecamatan"
                  type="text"
                  value={kecamatan}
                  onChange={(e) => setKecamatan(e.target.value)}
                  placeholder="Pilih / ketik kecamatan..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="f-permohonan" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  JENIS PERMOHONAN *
                </label>
                <input
                  id="f-permohonan"
                  list="dl-permohonan"
                  type="text"
                  required
                  value={permohonan}
                  onChange={(e) => setPermohonan(e.target.value)}
                  placeholder="Pilih jenis permohonan..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
            </div>
          </div>

          {/* Bagian 2 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-3.5">
            <h4 className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
              2. Petugas &amp; Progres Tanggal Tahapan
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label htmlFor="f-nama-pu" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Nama PU (Petugas Ukur)
                </label>
                <input
                  id="f-nama-pu"
                  list="dl-nama-pu"
                  type="text"
                  value={namaPU}
                  onChange={(e) => setNamaPU(e.target.value)}
                  placeholder="Pilih / ketik Nama PU..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold focus:outline-none focus:border-brand-blue"
                />
              </div>

              <FormDateField
                idInput="f-tgl-spk"
                label="Tanggal SPK"
                isoValue={tglSPKISO}
                onIsoChange={setTglSPKISO}
                onBukaDatePicker={onBukaDatePicker}
                onSyncOpenDatePicker={onSyncOpenDatePicker}
                noteText={noteSpk}
              />

              <FormDateField
                idInput="f-tgl-setor"
                label="TGL Setor PU"
                isoValue={tglSetorPUISO}
                onIsoChange={setTglSetorPUISO}
                onBukaDatePicker={onBukaDatePicker}
                onSyncOpenDatePicker={onSyncOpenDatePicker}
              />

              <div>
                <label htmlFor="f-nama-pg" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Nama PG dan Entry SU
                </label>
                <input
                  id="f-nama-pg"
                  list="dl-nama-pg"
                  type="text"
                  value={namaPG}
                  onChange={(e) => setNamaPG(e.target.value)}
                  placeholder="Pilih / ketik Nama PG..."
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold focus:outline-none focus:border-brand-blue"
                />
              </div>

              <FormDateField
                idInput="f-tgl-tematik"
                label="Korsub Tematik"
                isoValue={korsubTematikISO}
                onIsoChange={setKorsubTematikISO}
                onBukaDatePicker={onBukaDatePicker}
                onSyncOpenDatePicker={onSyncOpenDatePicker}
              />

              <FormDateField
                idInput="f-tgl-survei"
                label="Korsub Survei"
                isoValue={korsubSurveiISO}
                onIsoChange={setKorsubSurveiISO}
                onBukaDatePicker={onBukaDatePicker}
                onSyncOpenDatePicker={onSyncOpenDatePicker}
              />

              <FormDateField
                idInput="f-tgl-kasi"
                label="Kasi"
                isoValue={kasiISO}
                onIsoChange={setKasiISO}
                onBukaDatePicker={onBukaDatePicker}
                onSyncOpenDatePicker={onSyncOpenDatePicker}
              />
            </div>
          </div>

          {/* Bagian 3 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-blue-50/50 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-400/30 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                3. Posisi Terkini &amp; Keterangan
              </h4>
              <span
                id="f-posisi-status-preview"
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${gayaLencanaStatus(
                  pem.statusStandar
                )}`}
              >
                {previewStatusLabel}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-posisi" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Posisi *
                </label>
                <PosisiChipSelect
                  id="f-posisi"
                  size="md"
                  value={String(posisi || '').trim()}
                  options={daftarOpsiPosisi}
                  ariaLabel="Pilih Posisi"
                  onChange={(nextVal) => {
                    setPosisi(nextVal);
                    if (editingBerkasId) {
                      const today = tanggalHariIniISO();
                      setTglPosisiISO(today);
                    }
                  }}
                />
              </div>

              <FormDateField
                idInput="f-tgl-posisi"
                label="TANGGAL POSISI"
                isoValue={tglPosisiISO}
                onIsoChange={setTglPosisiISO}
                onBukaDatePicker={onBukaDatePicker}
                onSyncOpenDatePicker={onSyncOpenDatePicker}
              />

              <div className="sm:col-span-2">
                <label htmlFor="f-keterangan" className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                  KETERANGAN
                </label>
                <textarea
                  id="f-keterangan"
                  rows={2}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Catatan keterangan atau posisi detail berkas..."
                  className="w-full p-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-blue"
                />
              </div>
            </div>
          </div>
        </form>

        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 dark:border-slate-800 bg-[#F7F9FC] dark:bg-[#162038] rounded-b-[24px] flex flex-wrap items-center justify-between gap-3">
          <div id="modal-delete-area">
            {editingBerkasId &&
              (!konfirmasiHapus ? (
                <button
                  type="button"
                  onClick={() => setKonfirmasiHapus(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/20 transition-smooth"
                >
                  Hapus Berkas
                </button>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onHapusBerkas(editingBerkasId)}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
                  >
                    Ya, Hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => setKonfirmasiHapus(false)}
                    className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                  >
                    Batal
                  </button>
                </div>
              ))}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onTutup}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#10172A] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50"
            >
              Batal
            </button>
            {!adalahEdit && (
              <button
                type="button"
                id="btn-simpan-tambah-lagi"
                onClick={() => submitForm(null, true)}
                disabled={saving}
                className="px-4 py-2.5 rounded-xl border border-brand-blue/40 bg-blue-50 dark:bg-blue-500/15 text-brand-blue hover:bg-blue-100 dark:hover:bg-blue-500/25 disabled:opacity-50 text-xs font-bold transition-smooth"
              >
                {saving ? 'Menyimpan...' : 'Simpan & Tambah Lagi'}
              </button>
            )}
            <button
              type="submit"
              form="form-berkas-opname"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-60 text-white text-xs font-bold shadow-blue-glow transition-smooth inline-flex items-center gap-2"
            >
              {saving && (
                <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
              )}
              <span>{saving ? 'Menyimpan...' : 'Simpan Berkas'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
