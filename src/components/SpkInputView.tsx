'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  DEFAULT_SPK_PEMETAAN_PERMOHONAN,
  DEFAULT_SPK_PEMETAAN_PU,
} from '@/data/constants';
import {
  formatTanggalTeks,
  isoKeDdMmYyyy,
  normalisasiNamaTeks,
  parseInputTanggalFleksibel,
} from '@/lib/berkas-engine';
import { parseDataUkurXlsxBuffer } from '@/lib/data-ukur-xlsx-reader';
import {
  DEFAULT_SIMON_WEBHOOK_URLS,
  generateAppsScriptBridgeCode,
} from '@/lib/google-apps-script-template';
import {
  bangunExistingIndexMap,
  bangunTsvSiapTempelOpname,
  rapikanKecamatanSpk,
  rapikanSpasiTeksNama,
  seleksiKandidatSpk,
  validasiWilayahKandidatSpk,
  type ValidasiWilayahDesaLookup,
} from '@/lib/spk-engine';
import {
  clearSavedDataUkurHandle,
  getSavedDataUkurHandleMeta,
  isFileSystemAccessSupported,
  pickAndSaveDataUkurFile,
  reloadSavedDataUkurFile,
  type SavedDataUkurHandleMeta,
} from '@/lib/spk-file-handle-store';
import { tanggalHariIniWibISO } from '@/lib/time-wib';
import type {
  DataUkurParseResult,
  GoogleSheetConfig,
  SpkCandidateRecord,
  SpkCommitItemInput,
  SpkCommitResponse,
  SpkConfig,
  SpkExistingIndexItem,
  SpkInputMode,
  SpkPreflightResponse,
} from '@/types/simon';

const LAN_PATH_DEFAULT =
  '\\\\bpn1212-spp20\\PemetaanSPP2\\SPK\\PENGOLAHAN DATA UKUR 2026 (Autosaved).xlsx';

interface SpkInputViewProps {
  spkConfig: SpkConfig;
  googleSheetConfig: GoogleSheetConfig | null;
  twoWayReady: boolean;
  masterPU: string[];
  masterPermohonan: string[];
  existingIndex: SpkExistingIndexItem[];
  wilayahLookup: ValidasiWilayahDesaLookup | null;
  onSaveSpkConfig: (nextConfig: SpkConfig) => Promise<boolean>;
  onPreflightCheck: (
    items: { noBerkas: string; tahun: string; nama: string }[]
  ) => Promise<SpkPreflightResponse | null>;
  onCommitSpk: (
    items: SpkCommitItemInput[],
    options?: { skipSheetsSync?: boolean }
  ) => Promise<SpkCommitResponse | null>;
  onRefreshServerData: () => void;
  onBukaKelola: () => void;
  onBukaPerubahan: () => void;
  onBukaPengaturanSheets: () => void;
  onToast: (msg: string) => void;
}

interface CandidateDraftOverride {
  noBerkas?: string;
  tahun?: string;
  nama?: string;
  desa?: string;
  kecamatan?: string;
  permohonan?: string;
  namaPU?: string;
  tglSPKISO?: string;
}

function geserTanggalIso(baseIso: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso);
  if (!m) return baseIso;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function formatLastModifiedIndo(ms: number): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('id-ID');
  }
}

const subscribeNoop = () => () => {};
const getClientOriginSnapshot = () =>
  typeof window !== 'undefined' ? window.location.origin : '';
const getServerOriginSnapshot = () => '';
const getClientFsSupportedSnapshot = () => isFileSystemAccessSupported();
const getServerFsSupportedSnapshot = () => false;

function SpkDateInlineInput({
  isoValue,
  onChangeIso,
  onToast,
}: {
  isoValue: string;
  onChangeIso: (iso: string) => void;
  onToast: (msg: string) => void;
}) {
  const [prevIso, setPrevIso] = useState<string>(isoValue);
  const [draft, setDraft] = useState<string>(isoKeDdMmYyyy(isoValue));

  if (prevIso !== isoValue) {
    setPrevIso(isoValue);
    setDraft(isoKeDdMmYyyy(isoValue));
  }

  const commit = () => {
    const clean = draft.trim();
    if (!clean) {
      onChangeIso('');
      return;
    }
    const parsed = parseInputTanggalFleksibel(clean);
    if (parsed) {
      setDraft(isoKeDdMmYyyy(parsed));
      onChangeIso(parsed);
    } else {
      setDraft(isoKeDdMmYyyy(isoValue));
      onToast('Gunakan format tanggal dd/MM/yyyy (contoh: 29/12/2026).');
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      value={draft}
      placeholder="29/12/2026"
      aria-label="Tanggal SPK format dd/MM/yyyy"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
      className={`w-[108px] h-8 px-2 rounded-lg text-xs font-semibold tabular-nums border focus:outline-none focus:ring-2 focus:ring-brand-blue/20 ${
        isoValue
          ? 'bg-white dark:bg-[#10172A] border-slate-200 dark:border-slate-700/70 text-slate-800 dark:text-slate-100 focus:border-brand-blue'
          : 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200'
      }`}
    />
  );
}

export default function SpkInputView({
  spkConfig,
  googleSheetConfig,
  twoWayReady,
  masterPU,
  masterPermohonan,
  existingIndex,
  wilayahLookup,
  onSaveSpkConfig,
  onPreflightCheck,
  onCommitSpk,
  onRefreshServerData,
  onBukaKelola,
  onBukaPerubahan,
  onBukaPengaturanSheets,
  onToast,
}: SpkInputViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [loadedFileMeta, setLoadedFileMeta] = useState<{
    name: string;
    sizeBytes: number;
    lastModified: number;
  } | null>(null);
  const [parsedDataUkur, setParsedDataUkur] = useState<DataUkurParseResult | null>(null);

  const fsSupported = useSyncExternalStore(
    subscribeNoop,
    getClientFsSupportedSnapshot,
    getServerFsSupportedSnapshot
  );
  const webhookOrigin = useSyncExternalStore(
    subscribeNoop,
    getClientOriginSnapshot,
    getServerOriginSnapshot
  );
  const [savedHandleMeta, setSavedHandleMeta] = useState<SavedDataUkurHandleMeta | null>(null);

  const [mode, setMode] = useState<SpkInputMode>('PASTE_LIST');
  const [pasteText, setPasteText] = useState('');
  const [dariTanggalISO, setDariTanggalISO] = useState(() =>
    geserTanggalIso(tanggalHariIniWibISO(), -7)
  );
  const [sampaiTanggalISO, setSampaiTanggalISO] = useState(() => tanggalHariIniWibISO());
  const [filterPU, setFilterPU] = useState('ALL');
  const [hanyaBelumDiOpname, setHanyaBelumDiOpname] = useState(true);

  const [overrides, setOverrides] = useState<Record<string, CandidateDraftOverride>>({});
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});

  const [committing, setCommitting] = useState(false);
  const [checkingPreflight, setCheckingPreflight] = useState(false);
  const [preflightResult, setPreflightResult] = useState<SpkPreflightResponse | null>(null);
  const [commitResult, setCommitResult] = useState<SpkCommitResponse | null>(null);
  const [outdatedScriptNotice, setOutdatedScriptNotice] = useState(false);

  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [mappingTab, setMappingTab] = useState<'PU' | 'PERMOHONAN'>('PU');
  const [draftSpkConfig, setDraftSpkConfig] = useState<SpkConfig>(spkConfig);
  const [newMentah, setNewMentah] = useState('');
  const [newStandar, setNewStandar] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (!fsSupported) return;
    let active = true;
    void getSavedDataUkurHandleMeta().then((meta) => {
      if (active && meta) setSavedHandleMeta(meta);
    });
    return () => {
      active = false;
    };
  }, [fsSupported]);

  useEffect(() => {
    if (!mappingModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMappingModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mappingModalOpen]);

  const appsScriptCode = useMemo(() => {
    const webhookUrls: string[] = [...DEFAULT_SIMON_WEBHOOK_URLS];
    if (webhookOrigin) {
      const currentUrl = `${webhookOrigin}/api/webhooks/sheets`;
      if (!webhookUrls.includes(currentUrl)) webhookUrls.push(currentUrl);
    }
    return generateAppsScriptBridgeCode({
      token: googleSheetConfig?.bridgeToken || 'GANTI_TOKEN_RAHASIA_MIN_16_KARAKTER',
      defaultSheetName: googleSheetConfig?.namaSheet || 'OPNAME',
      webhookUrls,
    });
  }, [googleSheetConfig?.bridgeToken, googleSheetConfig?.namaSheet, webhookOrigin]);

  const existingMap = useMemo(() => bangunExistingIndexMap(existingIndex), [existingIndex]);

  const bacaFileDataUkur = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.xlsx')) {
        setParseError('File harus berformat Excel .xlsx (contoh: PENGOLAHAN DATA UKUR 2026 (Autosaved).xlsx).');
        return;
      }
      setParsing(true);
      setParseError(null);
      setCommitResult(null);
      setOutdatedScriptNotice(false);
      try {
        const buffer = await file.arrayBuffer();
        const res = await parseDataUkurXlsxBuffer(buffer, { sheetName: 'DATA UKUR' });
        setParsedDataUkur(res);
        setLoadedFileMeta({
          name: file.name,
          sizeBytes: file.size,
          lastModified: file.lastModified,
        });
        setOverrides({});
        setSelectedMap({});

        // Sesuaikan rentang tanggal default ke tanggal SPK terbaru yang ada di file
        let latestIso = '';
        for (let i = res.rows.length - 1; i >= 0; i--) {
          const r = res.rows[i];
          if (r.tglSpkRaw && r.tglSpkRaw.includes('2026')) {
            const p = seleksiKandidatSpk({
              rows: [r],
              mode: 'AUTO_DETECT',
              existingList: [],
              spkConfig,
            }).kandidat[0];
            if (p?.tglSPKISO) {
              latestIso = p.tglSPKISO;
              break;
            }
          }
        }
        if (latestIso) {
          setSampaiTanggalISO(latestIso);
          setDariTanggalISO(geserTanggalIso(latestIso, -7));
        }

        onToast(
          `Sheet "${res.sheetName}" terbaca (${res.totalValidRows.toLocaleString('id-ID')} baris, ${res.parseTimeMs} ms).`
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal membaca file Excel DATA UKUR.';
        setParseError(msg);
        onToast(msg);
      } finally {
        setParsing(false);
      }
    },
    [onToast, spkConfig]
  );

  const handleTautkanFileLan = async () => {
    try {
      const picked = await pickAndSaveDataUkurFile();
      if (!picked) return;
      setSavedHandleMeta({
        name: picked.name,
        savedAtISO: new Date().toISOString(),
      });
      await bacaFileDataUkur(picked.file);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menautkan file dari folder jaringan.';
      setParseError(msg);
      onToast(msg);
    }
  };

  const handleMuatUlangFileLan = async () => {
    try {
      const reloaded = await reloadSavedDataUkurFile();
      if (!reloaded) {
        onToast('Tautan file belum tersimpan. Silakan pilih file terlebih dahulu.');
        return;
      }
      await bacaFileDataUkur(reloaded.file);
    } catch (err) {
      const isUnreachable =
        err instanceof DOMException &&
        (err.name === 'NotFoundError' ||
          err.name === 'NotReadableError' ||
          err.name === 'SecurityError');
      const msg = isUnreachable
        ? 'File tertaut tidak dapat dijangkau dari jaringan ini. Pastikan perangkat sedang terhubung ke jaringan lokal (LAN) kantor (\\\\bpn1212-spp20), atau pilih salinan file .xlsx secara manual lewat tombol "Pilih File Excel (.xlsx)".'
        : err instanceof Error
        ? err.message
        : 'Gagal membaca ulang file tertaut. Pastikan perangkat terhubung ke LAN kantor atau pilih file .xlsx manual.';
      setParseError(msg);
      onToast(msg);
    }
  };

  const handlePutusTautanFileLan = async () => {
    await clearSavedDataUkurHandle();
    setSavedHandleMeta(null);
    onToast('Tautan file LAN dihapus dari browser ini.');
  };

  const seleksiBase = useMemo(() => {
    if (!parsedDataUkur) return null;
    return seleksiKandidatSpk({
      rows: parsedDataUkur.rows,
      mode,
      pasteQueryText: pasteText,
      dariTanggalISO,
      sampaiTanggalISO,
      filterPU,
      hanyaBelumDiOpname,
      spkConfig,
      existingList: existingIndex,
      wilayahLookup,
    });
  }, [
    parsedDataUkur,
    mode,
    pasteText,
    dariTanggalISO,
    sampaiTanggalISO,
    filterPU,
    hanyaBelumDiOpname,
    spkConfig,
    existingIndex,
    wilayahLookup,
  ]);

  // Terapkan edit inline user terhadap kandidat dan re-evaluasi peringatan + duplikasi
  const kandidatAktif = useMemo<SpkCandidateRecord[]>(() => {
    if (!seleksiBase) return [];
    return seleksiBase.kandidat.map((base) => {
      const ov = overrides[base.uid];
      if (!ov) return base;

      const noBerkas = ov.noBerkas !== undefined ? ov.noBerkas.trim() : base.noBerkas;
      const tahun = ov.tahun !== undefined ? ov.tahun.trim() : base.tahun;
      const kunci = noBerkas && tahun ? `${noBerkas}/${tahun}` : noBerkas;
      const nama = ov.nama !== undefined ? rapikanSpasiTeksNama(ov.nama) : base.nama;
      const desa = ov.desa !== undefined ? rapikanSpasiTeksNama(ov.desa) : base.desa;
      const kecamatan =
        ov.kecamatan !== undefined ? rapikanKecamatanSpk(ov.kecamatan) : base.kecamatan;
      const permohonan =
        ov.permohonan !== undefined
          ? ov.permohonan.trim().replace(/\s+/g, ' ')
          : base.permohonan;
      const namaPU = ov.namaPU !== undefined ? rapikanSpasiTeksNama(ov.namaPU) : base.namaPU;
      const tglSPKISO = ov.tglSPKISO !== undefined ? ov.tglSPKISO.trim() : base.tglSPKISO;
      const tglSPKTeks = tglSPKISO ? formatTanggalTeks(tglSPKISO) : '';

      const existingInfo = kunci ? existingMap.get(kunci.toUpperCase()) : undefined;
      const sudahAdaDiOpname = Boolean(existingInfo);
      const wilayahCek = validasiWilayahKandidatSpk(kecamatan, desa, wilayahLookup);

      const peringatan: string[] = [];
      let peringatanKritis = false;
      if (!noBerkas || !/^\d{4}$/.test(tahun)) {
        peringatan.push('Nomor berkas atau tahun 4 digit belum lengkap');
        peringatanKritis = true;
      }
      if (!nama) {
        peringatan.push('Nama pemohon kosong');
        peringatanKritis = true;
      }
      if (!desa || !kecamatan) {
        peringatan.push('Desa atau kecamatan masih kosong');
        peringatanKritis = true;
      }
      if (!permohonan) {
        peringatan.push('Jenis permohonan kosong');
        peringatanKritis = true;
      }
      if (!namaPU) {
        peringatan.push('Nama Petugas Ukur (PU) wajib dipilih');
        peringatanKritis = true;
      }
      if (!tglSPKISO) {
        peringatan.push('Tanggal SPK wajib diisi (format dd/MM/yyyy)');
        peringatanKritis = true;
      }
      if (!wilayahCek.valid && wilayahCek.saran) {
        peringatan.push(wilayahCek.saran);
      }

      return {
        ...base,
        noBerkas,
        tahun,
        kunci,
        nama,
        desa,
        kecamatan,
        permohonan,
        namaPU,
        tglSPKISO,
        tglSPKTeks,
        posisiAsli: namaPU,
        tanggalPosisiISO: tglSPKISO,
        sudahAdaDiOpname,
        existingInfo,
        peringatan,
        peringatanKritis,
        wilayahValidPeta: wilayahCek.valid,
        saranWilayah: wilayahCek.saran,
      };
    });
  }, [seleksiBase, overrides, existingMap, wilayahLookup]);

  const isRowSelected = useCallback(
    (k: SpkCandidateRecord): boolean => {
      if (k.sudahAdaDiOpname) return false;
      if (Object.prototype.hasOwnProperty.call(selectedMap, k.uid)) {
        return Boolean(selectedMap[k.uid]);
      }
      // Default: otomatis centang baris baru yang tidak punya peringatan kritis
      return !k.peringatanKritis;
    },
    [selectedMap]
  );

  const selectedCandidates = useMemo(
    () => kandidatAktif.filter((k) => isRowSelected(k)),
    [kandidatAktif, isRowSelected]
  );

  const selectedSiapKirim = useMemo(
    () => selectedCandidates.filter((k) => !k.peringatanKritis && !k.sudahAdaDiOpname),
    [selectedCandidates]
  );

  const selectedBelumLengkapCount = selectedCandidates.length - selectedSiapKirim.length;

  const updateOverride = (uid: string, patch: CandidateDraftOverride) => {
    setOverrides((prev) => ({
      ...prev,
      [uid]: {
        ...(prev[uid] || {}),
        ...patch,
      },
    }));
  };

  const toggleSelectRow = (uid: string, nextVal: boolean) => {
    setSelectedMap((prev) => ({ ...prev, [uid]: nextVal }));
  };

  const toggleSelectAllEligible = (selectAll: boolean) => {
    const next: Record<string, boolean> = { ...selectedMap };
    for (const k of kandidatAktif) {
      if (!k.sudahAdaDiOpname) {
        next[k.uid] = selectAll;
      }
    }
    setSelectedMap(next);
  };

  const terapkanPresetRentang = (hari: number | 'BULAN_INI') => {
    const akhir = sampaiTanggalISO || tanggalHariIniWibISO();
    if (hari === 'BULAN_INI') {
      const ym = akhir.slice(0, 7);
      setDariTanggalISO(`${ym}-01`);
      setSampaiTanggalISO(akhir);
      return;
    }
    setDariTanggalISO(geserTanggalIso(akhir, -hari));
    setSampaiTanggalISO(akhir);
  };

  const bangunPayloadDariKandidat = (list: SpkCandidateRecord[]): SpkCommitItemInput[] =>
    list.map((k) => ({
      sourceRowExcel: k.sourceRowExcel,
      noBerkas: k.noBerkas,
      tahun: k.tahun,
      nama: k.nama,
      desa: k.desa,
      kecamatanAsli: k.kecamatan,
      permohonan: k.permohonan,
      namaPU: k.namaPU,
      tglSPKISO: k.tglSPKISO,
    }));

  const handleSalinTsv = async () => {
    if (selectedSiapKirim.length === 0) {
      onToast('Pilih minimal 1 berkas siap kirim untuk disalin.');
      return;
    }
    const tsv = bangunTsvSiapTempelOpname(bangunPayloadDariKandidat(selectedSiapKirim));
    try {
      await navigator.clipboard.writeText(tsv);
      onToast(
        `${selectedSiapKirim.length} baris standar OPNAME (format dd/MM/yyyy) disalin. Tinggal Paste di kolom A baris kosong tab OPNAME.`
      );
    } catch {
      onToast('Browser membatasi akses clipboard. Izinkan clipboard lalu coba lagi.');
    }
  };

  const handleSalinLanPath = async () => {
    try {
      await navigator.clipboard.writeText(LAN_PATH_DEFAULT);
      onToast('Path file jaringan disalin. Tempel di kotak File name saat memilih file.');
    } catch {
      onToast('Gagal menyalin path ke clipboard.');
    }
  };

  const handleSalinAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      onToast(
        'Kode Google Apps Script terbaru disalin. Tempel di Apps Script lalu Deploy -> Manage deployments -> Edit -> New version.'
      );
    } catch {
      onToast('Gagal menyalin skrip ke clipboard.');
    }
  };

  const handlePreflightCheckClick = async () => {
    if (checkingPreflight || !twoWayReady) return;
    setCheckingPreflight(true);
    setOutdatedScriptNotice(false);
    try {
      const targetItems = selectedSiapKirim.map((k) => ({
        noBerkas: k.noBerkas,
        tahun: k.tahun,
        nama: k.nama,
      }));
      const res = await onPreflightCheck(targetItems);
      if (!res) return;
      setPreflightResult(res);
      if (res.code === 'APPS_SCRIPT_OUTDATED') {
        setOutdatedScriptNotice(true);
      }
    } finally {
      setCheckingPreflight(false);
    }
  };

  const handleSubmitSpk = async (skipSheetsSync = false) => {
    if (committing) return;
    if (selectedCandidates.length === 0) {
      onToast('Centang minimal 1 berkas SPK yang akan diinput.');
      return;
    }
    if (selectedBelumLengkapCount > 0) {
      onToast(
        `Masih ada ${selectedBelumLengkapCount} berkas tercentang yang belum lengkap (mis. PU atau Tanggal SPK kosong). Lengkapi terlebih dahulu atau hapus centangnya.`
      );
      return;
    }
    if (selectedSiapKirim.length > 200) {
      onToast('Maksimal 200 berkas SPK per pengiriman. Bagi menjadi beberapa batch.');
      return;
    }

    setCommitting(true);
    setOutdatedScriptNotice(false);
    try {
      const payload = bangunPayloadDariKandidat(selectedSiapKirim);
      const res = await onCommitSpk(payload, { skipSheetsSync });
      if (!res) return;

      setCommitResult(res);
      if (res.code === 'APPS_SCRIPT_OUTDATED') {
        setOutdatedScriptNotice(true);
      }
      if (res.ok && res.insertedCount > 0) {
        // Kosongkan override untuk baris yang baru saja berhasil dikirim
        setSelectedMap({});
      }
    } finally {
      setCommitting(false);
    }
  };

  const daftarPuOpsi = useMemo(() => {
    const map = new Map<string, string>();
    for (const pu of masterPU) {
      const k = normalisasiNamaTeks(pu);
      if (k && !map.has(k)) map.set(k, pu);
    }
    for (const item of spkConfig.pemetaanPU) {
      const k = normalisasiNamaTeks(item.standar);
      if (k && !map.has(k)) map.set(k, item.standar);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [masterPU, spkConfig.pemetaanPU]);

  const handleTambahAturanMapping = () => {
    const m = newMentah.trim().replace(/\s+/g, ' ').toUpperCase();
    const s = newStandar.trim().replace(/\s+/g, ' ');
    if (!m || !s) {
      onToast('Isi nilai asal (DATA UKUR) dan nilai baku (OPNAME).');
      return;
    }
    setDraftSpkConfig((prev) => {
      const field = mappingTab === 'PU' ? 'pemetaanPU' : 'pemetaanPermohonan';
      const filtered = prev[field].filter((x) => normalisasiNamaTeks(x.mentah) !== m);
      return {
        ...prev,
        [field]: [{ mentah: m, standar: mappingTab === 'PU' ? s.toUpperCase() : s }, ...filtered],
      };
    });
    setNewMentah('');
    setNewStandar('');
  };

  const handleHapusAturanMapping = (mentahKey: string) => {
    setDraftSpkConfig((prev) => {
      const field = mappingTab === 'PU' ? 'pemetaanPU' : 'pemetaanPermohonan';
      return {
        ...prev,
        [field]: prev[field].filter((x) => x.mentah !== mentahKey),
      };
    });
  };

  const handleSimpanKamus = async () => {
    setSavingConfig(true);
    try {
      const ok = await onSaveSpkConfig(draftSpkConfig);
      if (ok) {
        setMappingModalOpen(false);
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const activeMappingList =
    mappingTab === 'PU' ? draftSpkConfig.pemetaanPU : draftSpkConfig.pemetaanPermohonan;

  return (
    <div id="view-spk" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBukaKelola}
          className="text-[13px] font-semibold text-brand-blue hover:underline w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue rounded-md"
        >
          ← Kembali ke Kelola Berkas
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefreshServerData}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#10172A] hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
          >
            Segarkan Indeks OPNAME
          </button>
          <button
            type="button"
            id="btn-buka-kamus-spk"
            onClick={() => {
              setDraftSpkConfig(spkConfig);
              setMappingModalOpen(true);
            }}
            className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#10172A] hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
          >
            Atur Kamus PU &amp; Permohonan
          </button>
        </div>
      </div>

      {/* Header & Status Koneksi Google Sheets */}
      <section className="bg-white dark:bg-[#10172A] rounded-[20px] p-4 sm:p-6 shadow-card border border-slate-100/80 dark:border-slate-800/80 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[18px] sm:text-[20px] font-bold text-slate-900 dark:text-slate-100">
                Input SPK (Data Ukur ke Sheet OPNAME)
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-brand-blue text-xs font-bold tabular-nums">
                {`${existingIndex.length.toLocaleString('id-ID')} berkas di OPNAME`}
              </span>
            </div>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 max-w-3xl">
              Tarik berkas SPK baru dari file Excel <code>PENGOLAHAN DATA UKUR 2026</code> (sheet{' '}
              <code>DATA UKUR</code>), rapikan format otomatis sesuai aturan OPNAME (kolom{' '}
              <code>B:I</code>, <code>O=Nama PU</code>, <code>P=Tgl SPK</code> dalam format{' '}
              <code>29/12/2026</code>, kolom progres <code>J:N, Q:R</code> kosong), cek duplikasi,
              lalu tambahkan langsung ke baris lanjutan tab <code>OPNAME</code> dan database SIMON.
            </p>
          </div>

          <div
            className={`p-3 rounded-2xl border text-xs shrink-0 lg:max-w-[340px] ${
              twoWayReady
                ? 'bg-emerald-50/75 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-400/30'
                : 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-400/30'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span
                className={`inline-flex items-center gap-1.5 font-bold ${
                  twoWayReady
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : 'text-amber-900 dark:text-amber-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    twoWayReady ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {twoWayReady
                  ? `Google Sheets 2 Arah Aktif (${googleSheetConfig?.namaSheet || 'OPNAME'})`
                  : 'Google Sheets 2 Arah Belum Aktif'}
              </span>
              <button
                type="button"
                onClick={onBukaPengaturanSheets}
                className="text-[11px] font-bold text-brand-blue hover:underline shrink-0"
              >
                Atur
              </button>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {twoWayReady
                ? 'Pengiriman akan menambah baris baru (append-only) ke tab OPNAME, mengecek duplikat real-time, lalu membaca ulang baris untuk verifikasi.'
                : 'Aktifkan Bridge Apps Script 2 arah di menu Impor Excel / Sheets untuk tulis otomatis, atau gunakan tombol Salin Baris (TSV).'}
            </p>
          </div>
        </div>

        {/* Langkah 1: Sumber File DATA UKUR */}
        <div className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 space-y-3">
          <div>
            <h2 className="text-[13.5px] font-bold text-slate-800 dark:text-slate-100">
              1. Muat File Excel PENGOLAHAN DATA UKUR 2026
            </h2>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
              File dibaca langsung di browser (hanya sheet <code>DATA UKUR</code>, tanpa upload 13 MB ke server) sehingga selalu mengambil data terbaru hari ini.
            </p>
          </div>

          <div
            id="spk-lan-warning-box"
            className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-300/80 dark:border-amber-500/35 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-200/80 dark:bg-amber-500/25 text-[10.5px] font-bold uppercase tracking-wide text-amber-950 dark:text-amber-200">
                  Khusus Jaringan Lokal (LAN Kantor)
                </span>
                <span className="text-[11.5px] font-semibold text-amber-950 dark:text-amber-100">
                  Path jaringan berikut tidak dapat diakses oleh server hosting cloud secara langsung.
                </span>
              </div>
              <button
                type="button"
                onClick={handleSalinLanPath}
                title="Salin path folder jaringan LAN kantor (khusus PC yang terhubung ke LAN kantor)"
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#10172A] border border-amber-300/80 dark:border-amber-500/40 hover:bg-amber-50 dark:hover:bg-white/5 text-[11px] font-semibold text-amber-950 dark:text-amber-200 transition-smooth shrink-0"
              >
                Salin Path LAN
              </button>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#10172A] border border-amber-200/80 dark:border-amber-500/30 text-[11.5px] text-slate-700 dark:text-slate-200 font-mono break-all">
              {LAN_PATH_DEFAULT}
            </div>
            <p className="text-[11px] text-amber-900/95 dark:text-amber-200/90 leading-relaxed">
              Path di atas dan tombol <strong>Tautkan File LAN (Khusus PC Kantor)</strong> hanya berfungsi jika SIMON dibuka dari <strong>PC yang terhubung ke jaringan lokal (LAN) kantor</strong> (Chrome/Edge). Jika membuka SIMON dari luar kantor atau perangkat non-LAN, cukup gunakan tombol <strong>Pilih File Excel (.xlsx)</strong> untuk mengunggah salinan file lokal.
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void bacaFileDataUkur(file);
            }}
            className={`rounded-2xl border-2 border-dashed p-4 sm:p-5 transition-smooth ${
              dragOver
                ? 'border-brand-blue bg-blue-50/70 dark:bg-blue-500/10'
                : 'border-slate-300 dark:border-slate-600/80 bg-white dark:bg-[#10172A]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void bacaFileDataUkur(f);
                e.target.value = '';
              }}
            />

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                {loadedFileMeta && parsedDataUkur ? (
                  <>
                    <p className="text-[13px] font-bold text-slate-900 dark:text-slate-100 break-words">
                      {loadedFileMeta.name}
                    </p>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      {`Sheet "${parsedDataUkur.sheetName}" • ${parsedDataUkur.totalValidRows.toLocaleString('id-ID')} baris berkas (${parsedDataUkur.totalRows2026.toLocaleString('id-ID')} baris 2026) • Diubah: ${formatLastModifiedIndo(loadedFileMeta.lastModified)} • Dibaca dalam ${parsedDataUkur.parseTimeMs} ms`}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100">
                      Pilih atau seret file PENGOLAHAN DATA UKUR 2026 (.xlsx) ke sini
                    </p>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      {fsSupported
                        ? 'Pilih file salinan lokal di perangkat mana saja, atau gunakan "Tautkan File LAN (Khusus PC Kantor)" di Chrome/Edge bila sedang terhubung ke LAN kantor.'
                        : 'Pilih atau seret file Excel .xlsx dari komputer Anda setiap kali akan menginput SPK.'}
                    </p>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  id="btn-pilih-file-data-ukur"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-10 px-4 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-60 text-white text-xs font-bold shadow-blue-glow transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                >
                  {parsing
                    ? 'Membaca DATA UKUR...'
                    : loadedFileMeta
                    ? 'Pilih File Lain (.xlsx)'
                    : 'Pilih File Excel (.xlsx)'}
                </button>

                {fsSupported && (
                  <>
                    {savedHandleMeta ? (
                      <>
                        <button
                          type="button"
                          id="btn-muat-ulang-file-lan"
                          disabled={parsing}
                          onClick={handleMuatUlangFileLan}
                          className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                          {`Muat Ulang Versi Terbaru (${savedHandleMeta.name.slice(0, 24)}${savedHandleMeta.name.length > 24 ? '...' : ''})`}
                        </button>
                        <button
                          type="button"
                          disabled={parsing}
                          onClick={handlePutusTautanFileLan}
                          className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-smooth"
                        >
                          Putus Tautan
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        id="btn-tautkan-file-lan"
                        disabled={parsing}
                        onClick={handleTautkanFileLan}
                        title="Hanya berfungsi di Chrome/Edge pada PC yang terhubung ke jaringan lokal (LAN) kantor"
                        className="h-10 px-3.5 rounded-xl border border-amber-400/70 bg-amber-50/80 dark:bg-amber-500/15 hover:bg-amber-100/80 dark:hover:bg-amber-500/25 text-amber-950 dark:text-amber-200 text-xs font-semibold transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                      >
                        Tautkan File LAN (Khusus PC Kantor)
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {parseError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 text-xs font-medium text-rose-800 dark:text-rose-200"
            >
              {parseError}
            </div>
          )}
        </div>
      </section>

      {/* Banner Update Apps Script bila versi lama */}
      {outdatedScriptNotice && (
        <section
          role="alert"
          className="bg-amber-50 dark:bg-amber-500/10 border border-amber-300/80 dark:border-amber-500/40 rounded-[20px] p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-bold text-amber-950 dark:text-amber-200">
                Perbarui Google Apps Script Sekali untuk Fitur Batch Input SPK
              </h2>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90 mt-0.5">
                Apps Script yang terpasang saat ini belum memiliki aksi <code>append_spk_batch</code> dan pengaman baris kosong <code>findLastDataRow_</code>. Salin kode terbaru, tempel di Ekstensi -&gt; Apps Script, lalu klik <strong>Deploy -&gt; Manage deployments -&gt; Edit -&gt; New version</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSalinAppsScript}
                className="h-9 px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-smooth"
              >
                Salin Skrip Apps Script Terbaru
              </button>
              <button
                type="button"
                onClick={onBukaPengaturanSheets}
                className="h-9 px-3 rounded-xl bg-white dark:bg-[#10172A] border border-amber-300 dark:border-amber-500/40 text-xs font-semibold text-amber-900 dark:text-amber-200 transition-smooth"
              >
                Buka Impor &amp; Sheets
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Laporan Verifikasi Akhir setelah Commit */}
      {commitResult && (
        <section
          id="spk-verification-report"
          className={`rounded-[20px] p-4 sm:p-6 shadow-card border space-y-4 ${
            commitResult.ok
              ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-400/30'
              : 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-200 dark:border-rose-400/30'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                className={`text-[15px] font-bold ${
                  commitResult.ok
                    ? 'text-emerald-900 dark:text-emerald-200'
                    : 'text-rose-900 dark:text-rose-200'
                }`}
              >
                {commitResult.ok
                  ? 'Laporan Verifikasi Akhir Input SPK'
                  : 'Pengiriman Input SPK Belum Berhasil'}
              </h2>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                {commitResult.message}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {commitResult.ok && commitResult.insertedCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={onBukaKelola}
                    className="h-9 px-3.5 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-semibold transition-smooth"
                  >
                    Lihat di Kelola Berkas
                  </button>
                  <button
                    type="button"
                    onClick={onBukaPerubahan}
                    className="h-9 px-3.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth"
                  >
                    History Perubahan (Undo)
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setCommitResult(null)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-[#10172A] text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Tutup Laporan
              </button>
            </div>
          </div>

          {Array.isArray(commitResult.verifiedRows) && commitResult.verifiedRows.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {`Hasil Pembacaan Ulang Google Sheets (${commitResult.verifiedRows.length} baris baru):`}
              </p>
              <div className="overflow-x-auto rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-white dark:bg-[#10172A]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-emerald-50/70 dark:bg-emerald-500/15 border-b border-emerald-100 dark:border-emerald-500/20 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3">Baris</th>
                      <th className="py-2.5 px-3">No. Berkas</th>
                      <th className="py-2.5 px-3">Nama Pemohon</th>
                      <th className="py-2.5 px-3">Desa / Kec.</th>
                      <th className="py-2.5 px-3">Permohonan</th>
                      <th className="py-2.5 px-3">Nama PU (H) &amp; Posisi (O)</th>
                      <th className="py-2.5 px-3">Tgl SPK (I) &amp; Posisi (P)</th>
                      <th className="py-2.5 px-3">Verifikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {commitResult.verifiedRows.map((vr) => (
                      <tr key={vr.rowExcel}>
                        <td className="py-2 px-3 font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                          {`#${vr.rowExcel}`}
                        </td>
                        <td className="py-2 px-3 font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {vr.berkas}
                        </td>
                        <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{vr.nama}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {`${vr.desa}, ${vr.kecamatan}`}
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-200">
                          {vr.permohonan}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-100">
                          {vr.namaPU === vr.posisiDisplay
                            ? vr.namaPU
                            : `${vr.namaPU} / ${vr.posisiDisplay}`}
                        </td>
                        <td className="py-2 px-3 tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                          {vr.tglSPKDisplay === vr.tglPosisiDisplay
                            ? vr.tglSPKDisplay
                            : `${vr.tglSPKDisplay} / ${vr.tglPosisiDisplay}`}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                              vr.tanggalSesuaiFormat && vr.kolomProgresKosong
                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                                : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200'
                            }`}
                          >
                            {vr.tanggalSesuaiFormat && vr.kolomProgresKosong
                              ? 'OK (dd/MM/yyyy & J:N, Q:R kosong)'
                              : 'Periksa format sel'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {Array.isArray(commitResult.skippedDuplicates) &&
            commitResult.skippedDuplicates.length > 0 && (
            <div className="p-3 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 space-y-1.5">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {`${commitResult.skippedDuplicates.length} berkas dilewati karena sudah ada di OPNAME:`}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {commitResult.skippedDuplicates.map((d, idx) => (
                  <span
                    key={`${d.kunci}-${idx}`}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    {`${d.kunci} (${d.alasan})`}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Langkah 2 & 3: Seleksi Berkas + Tabel Pratinjau (tampil setelah file DATA UKUR dimuat) */}
      {parsedDataUkur && (
        <>
          <section className="bg-white dark:bg-[#10172A] rounded-[20px] p-4 sm:p-6 shadow-card border border-slate-100/80 dark:border-slate-800/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                  2. Pilih Berkas SPK dari Sheet DATA UKUR
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilih metode pencarian: tempel daftar nomor berkas SPK atau deteksi otomatis berkas SPK baru yang belum ada di OPNAME.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Mode seleksi berkas SPK"
                className="inline-flex p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 w-fit"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'PASTE_LIST'}
                  onClick={() => setMode('PASTE_LIST')}
                  className={`h-9 px-3.5 rounded-lg text-xs font-bold transition-smooth ${
                    mode === 'PASTE_LIST'
                      ? 'bg-white dark:bg-[#10172A] text-brand-blue shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Tempel Daftar Nomor
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'AUTO_DETECT'}
                  onClick={() => setMode('AUTO_DETECT')}
                  className={`h-9 px-3.5 rounded-lg text-xs font-bold transition-smooth ${
                    mode === 'AUTO_DETECT'
                      ? 'bg-white dark:bg-[#10172A] text-brand-blue shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Deteksi Otomatis SPK Baru
                </button>
              </div>
            </div>

            {mode === 'PASTE_LIST' ? (
              <div className="space-y-2.5">
                <label
                  htmlFor="spk-paste-textarea"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Daftar Nomor Berkas SPK (pisahkan per baris, koma, atau spasi)
                </label>
                <textarea
                  id="spk-paste-textarea"
                  rows={4}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'Contoh:\n97301/2026\n97302/2026\n96971/2026'}
                  className="w-full p-3 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs font-mono text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-brand-blue focus:bg-white dark:focus:bg-[#10172A]"
                />
                {seleksiBase && seleksiBase.tidakDitemukan.length > 0 && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 space-y-1">
                    <p className="text-xs font-bold text-rose-800 dark:text-rose-200">
                      {`${seleksiBase.tidakDitemukan.length} nomor berkas tidak ditemukan di sheet DATA UKUR:`}
                    </p>
                    <p className="text-[11.5px] font-mono text-rose-700 dark:text-rose-300">
                      {seleksiBase.tidakDitemukan.join(', ')}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                    Preset Cepat:
                  </span>
                  <button
                    type="button"
                    onClick={() => terapkanPresetRentang(0)}
                    className="h-8 px-3 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 hover:border-brand-blue text-[11.5px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Tanggal Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={() => terapkanPresetRentang(3)}
                    className="h-8 px-3 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 hover:border-brand-blue text-[11.5px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    3 Hari Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={() => terapkanPresetRentang(7)}
                    className="h-8 px-3 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 hover:border-brand-blue text-[11.5px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    7 Hari Terakhir
                  </button>
                  <button
                    type="button"
                    onClick={() => terapkanPresetRentang('BULAN_INI')}
                    className="h-8 px-3 rounded-lg bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 hover:border-brand-blue text-[11.5px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Bulan Berjalan
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Dari Tanggal SPK
                    </label>
                    <input
                      type="date"
                      value={dariTanggalISO}
                      onChange={(e) => setDariTanggalISO(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Sampai Tanggal SPK
                    </label>
                    <input
                      type="date"
                      value={sampaiTanggalISO}
                      onChange={(e) => setSampaiTanggalISO(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Filter Petugas Ukur (PU)
                    </label>
                    <select
                      value={filterPU}
                      onChange={(e) => setFilterPU(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <option value="ALL">Semua Petugas Ukur</option>
                      <option value="TANPA_PU">Belum Ada PU di DATA UKUR</option>
                      {daftarPuOpsi.map((pu) => (
                        <option key={pu} value={pu}>
                          {pu}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <label className="w-full h-10 px-3 rounded-xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200 dark:border-slate-700/70 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hanyaBelumDiOpname}
                        onChange={(e) => setHanyaBelumDiOpname(e.target.checked)}
                        className="w-4 h-4 rounded accent-brand-blue"
                      />
                      <span>Hanya yang belum di OPNAME</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Langkah 3: Tabel Pratinjau & Edit Inline Standar OPNAME */}
          <section className="bg-white dark:bg-[#10172A] rounded-[20px] p-4 sm:p-6 shadow-card border border-slate-100/80 dark:border-slate-800/80 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                  3. Pratinjau Standar OPNAME &amp; Pengiriman
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                    {`Tampil: ${kandidatAktif.length}`}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {`Siap Kirim (Tercentang): ${selectedSiapKirim.length}`}
                  </span>
                  {seleksiBase && seleksiBase.duplikatCount > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {`Sudah di OPNAME: ${seleksiBase.duplikatCount}`}
                    </span>
                  )}
                  {selectedBelumLengkapCount > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 font-bold text-amber-800 dark:text-amber-200 tabular-nums">
                      {`Perlu Dilengkapi: ${selectedBelumLengkapCount}`}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {twoWayReady && (
                  <button
                    type="button"
                    id="btn-cek-baris-live-sheets"
                    disabled={checkingPreflight || committing}
                    onClick={() => void handlePreflightCheckClick()}
                    className="h-10 px-3.5 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/75 dark:bg-emerald-500/15 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/25 disabled:opacity-50 text-xs font-bold text-emerald-800 dark:text-emerald-200 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    {checkingPreflight ? 'Mengecek Baris Live...' : 'Cek Baris Live di Sheets'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSalinTsv}
                  disabled={selectedSiapKirim.length === 0}
                  className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-smooth"
                >
                  Salin Baris (TSV)
                </button>
                <button
                  type="button"
                  id="btn-kirim-spk-opname"
                  disabled={committing || selectedSiapKirim.length === 0 || selectedBelumLengkapCount > 0}
                  onClick={() => void handleSubmitSpk(false)}
                  className="h-10 px-4 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-50 text-white text-xs font-bold shadow-blue-glow transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
                >
                  {committing
                    ? 'Mengirim & Memverifikasi...'
                    : twoWayReady
                    ? `Kirim ${selectedSiapKirim.length} Berkas ke OPNAME & SIMON`
                    : `Simpan ${selectedSiapKirim.length} Berkas ke SIMON`}
                </button>
              </div>
            </div>

            {preflightResult && (
              <div
                id="spk-preflight-panel"
                className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
                  !preflightResult.ok
                    ? 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-200 dark:border-rose-400/30'
                    : preflightResult.lastRowSummary?.isPartialRow ||
                      (Array.isArray(preflightResult.liveDuplicates) &&
                        preflightResult.liveDuplicates.length > 0)
                    ? 'bg-amber-50/85 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40'
                    : 'bg-emerald-50/75 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-400/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {preflightResult.ok
                      ? `Pengecekan Baris Live Tab ${preflightResult.sheetName || 'OPNAME'}${preflightResult.checkedAt ? ` (${preflightResult.checkedAt})` : ''}`
                      : 'Pengecekan Baris Live Gagal'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPreflightResult(null)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-300"
                  >
                    Tutup
                  </button>
                </div>

                <p className="text-slate-700 dark:text-slate-200">{preflightResult.message}</p>

                {preflightResult.ok && preflightResult.lastRowSummary && (
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-300">
                    {`Baris terisi terakhir saat ini: #${preflightResult.lastRowSummary.rowExcel} (${preflightResult.lastRowSummary.berkas} | ${preflightResult.lastRowSummary.nama} | Posisi: ${preflightResult.lastRowSummary.posisi}). Saat kirim nanti, sistem tetap mengecek ulang seluruh kolom tepat sebelum menulis (auto-geser bila ada user lain baru mengisi).`}
                  </p>
                )}

                {preflightResult.ok && preflightResult.lastRowSummary?.isPartialRow && (
                  <div className="p-2.5 rounded-xl bg-amber-100/80 dark:bg-amber-500/20 text-amber-950 dark:text-amber-100 font-semibold">
                    {`Perhatian: Baris #${preflightResult.lastRowSummary.rowExcel} tampak baru terisi sebagian (${preflightResult.lastRowSummary.filledColCount} kolom) yang menandakan kemungkinan ada user lain sedang mengetik. Berkas baru akan otomatis masuk setelahnya (mulai baris #${preflightResult.nextStartRow}) agar tidak bentrok.`}
                  </div>
                )}

                {Array.isArray(preflightResult.liveDuplicates) &&
                  preflightResult.liveDuplicates.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-amber-200 dark:border-amber-500/30 space-y-1">
                      <p className="font-bold text-amber-900 dark:text-amber-200">
                        {`${preflightResult.liveDuplicates.length} berkas tercentang ternyata baru saja tercatat di Google Sheets:`}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {preflightResult.liveDuplicates.map((d, idx) => (
                          <span
                            key={`${d.kunci}-${idx}`}
                            className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-[11px] font-medium text-amber-950 dark:text-amber-200"
                          >
                            {`${d.kunci} (${d.alasan})`}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}

            {kandidatAktif.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60 text-center space-y-1">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {mode === 'PASTE_LIST'
                    ? 'Belum ada daftar nomor berkas SPK yang ditempel'
                    : 'Tidak ada berkas SPK baru pada filter tanggal dan PU ini'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'PASTE_LIST'
                    ? 'Tempel satu atau beberapa nomor berkas (contoh: 97301/2026) pada kotak di atas.'
                    : 'Perluas rentang Tanggal SPK atau matikan centang "Hanya yang belum di OPNAME" untuk melihat semua berkas.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
                <table className="w-full text-left border-collapse text-xs min-w-[1140px]">
                  <thead>
                    <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-3 w-10">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua berkas baru"
                          checked={
                            kandidatAktif.some((k) => !k.sudahAdaDiOpname) &&
                            kandidatAktif
                              .filter((k) => !k.sudahAdaDiOpname)
                              .every((k) => isRowSelected(k))
                          }
                          onChange={(e) => toggleSelectAllEligible(e.target.checked)}
                          className="w-4 h-4 rounded accent-brand-blue"
                        />
                      </th>
                      <th className="py-3 px-3">No. Berkas (B) &amp; Tahun (C)</th>
                      <th className="py-3 px-3">Nama Pemohon (D)</th>
                      <th className="py-3 px-3">Desa (E) &amp; Kecamatan (F)</th>
                      <th className="py-3 px-3">Jenis Permohonan (G)</th>
                      <th className="py-3 px-3">Nama PU (H) = Posisi (O)</th>
                      <th className="py-3 px-3">Tgl SPK (I) = Tgl Posisi (P)</th>
                      <th className="py-3 px-3">Status &amp; Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {kandidatAktif.map((k) => {
                      const checked = isRowSelected(k);
                      const rowBg = k.sudahAdaDiOpname
                        ? 'bg-slate-50/80 dark:bg-slate-900/40 opacity-75'
                        : k.peringatanKritis
                        ? 'bg-amber-50/50 dark:bg-amber-500/5'
                        : '';
                      const kecBerubah =
                        k.kecamatanRaw &&
                        k.kecamatanRaw.trim().toUpperCase() !== k.kecamatan;

                      return (
                        <tr key={k.uid} className={rowBg}>
                          <td className="py-2.5 px-3 align-top">
                            <input
                              type="checkbox"
                              disabled={k.sudahAdaDiOpname}
                              checked={checked}
                              aria-label={`Pilih berkas ${k.kunci}`}
                              onChange={(e) => toggleSelectRow(k.uid, e.target.checked)}
                              className="w-4 h-4 mt-1.5 rounded accent-brand-blue disabled:opacity-40"
                            />
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={k.noBerkas}
                                disabled={k.sudahAdaDiOpname}
                                aria-label="Nomor berkas"
                                onChange={(e) =>
                                  updateOverride(k.uid, { noBerkas: e.target.value })
                                }
                                className="w-[84px] h-8 px-2 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-bold tabular-nums text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                              />
                              <span className="text-slate-400 font-bold">/</span>
                              <input
                                type="text"
                                value={k.tahun}
                                disabled={k.sudahAdaDiOpname}
                                aria-label="Tahun berkas"
                                onChange={(e) =>
                                  updateOverride(k.uid, { tahun: e.target.value })
                                }
                                className="w-[54px] h-8 px-1.5 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-bold tabular-nums text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                              />
                            </div>
                            <p className="text-[10.5px] text-slate-400 mt-1 tabular-nums">
                              {`Baris DU #${k.sourceRowExcel}${k.noSpk ? ` • SPK ${k.noSpk}` : ''}`}
                            </p>
                          </td>

                          <td className="py-2.5 px-3 align-top">
                            <input
                              type="text"
                              value={k.nama}
                              disabled={k.sudahAdaDiOpname}
                              aria-label="Nama pemohon"
                              onChange={(e) =>
                                updateOverride(k.uid, { nama: e.target.value })
                              }
                              className="w-full min-w-[170px] h-8 px-2 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-semibold text-slate-800 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                            />
                          </td>

                          <td className="py-2.5 px-3 align-top space-y-1">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={k.desa}
                                disabled={k.sudahAdaDiOpname}
                                placeholder="DESA"
                                aria-label="Desa"
                                onChange={(e) =>
                                  updateOverride(k.uid, { desa: e.target.value })
                                }
                                className="w-[125px] h-8 px-2 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-medium text-slate-800 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                              />
                              <input
                                type="text"
                                value={k.kecamatan}
                                disabled={k.sudahAdaDiOpname}
                                placeholder="KECAMATAN"
                                aria-label="Kecamatan"
                                onChange={(e) =>
                                  updateOverride(k.uid, { kecamatan: e.target.value })
                                }
                                className="w-[120px] h-8 px-2 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-medium text-slate-800 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                              {kecBerubah && (
                                <span className="text-blue-700 dark:text-sky-300 font-medium">
                                  {`Dirapikan dari "${k.kecamatanRaw}"`}
                                </span>
                              )}
                              {wilayahLookup && (
                                <span
                                  className={
                                    k.wilayahValidPeta
                                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                      : 'text-amber-700 dark:text-amber-300 font-semibold'
                                  }
                                >
                                  {k.wilayahValidPeta ? 'Cocok peta Jombang' : 'Cek ejaan desa/kec'}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top">
                            <input
                              type="text"
                              list="spk-dl-permohonan"
                              value={k.permohonan}
                              disabled={k.sudahAdaDiOpname}
                              aria-label="Jenis permohonan"
                              onChange={(e) =>
                                updateOverride(k.uid, { permohonan: e.target.value })
                              }
                              className="w-full min-w-[200px] h-8 px-2 rounded-lg bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 font-medium text-slate-800 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                            />
                            {k.jenisKegiatanRaw &&
                              normalisasiNamaTeks(k.jenisKegiatanRaw) !==
                                normalisasiNamaTeks(k.permohonan) && (
                                <p className="text-[10.5px] text-blue-700 dark:text-sky-300 mt-1">
                                  {`Asal DU: ${k.jenisKegiatanRaw}`}
                                </p>
                              )}
                          </td>

                          <td className="py-2.5 px-3 align-top">
                            <select
                              value={
                                daftarPuOpsi.includes(k.namaPU)
                                  ? k.namaPU
                                  : k.namaPU
                                  ? '__CUSTOM__'
                                  : ''
                              }
                              disabled={k.sudahAdaDiOpname}
                              aria-label="Nama Petugas Ukur"
                              onChange={(e) => {
                                if (e.target.value !== '__CUSTOM__') {
                                  updateOverride(k.uid, { namaPU: e.target.value });
                                }
                              }}
                              className={`w-[165px] h-8 px-2 rounded-lg border text-xs font-semibold disabled:opacity-60 ${
                                k.namaPU
                                  ? 'bg-white dark:bg-[#10172A] border-slate-200 dark:border-slate-700/70 text-slate-800 dark:text-slate-100'
                                  : 'bg-amber-50 dark:bg-amber-500/15 border-amber-400 text-amber-900 dark:text-amber-200'
                              }`}
                            >
                              <option value="">-- Pilih PU --</option>
                              {k.namaPU && !daftarPuOpsi.includes(k.namaPU) && (
                                <option value="__CUSTOM__">{k.namaPU}</option>
                              )}
                              {daftarPuOpsi.map((pu) => (
                                <option key={pu} value={pu}>
                                  {pu}
                                </option>
                              ))}
                            </select>
                            {k.puRawList.length > 0 && (
                              <p className="text-[10.5px] text-slate-400 mt-1">
                                {`Asal DU: ${k.puRawList.join(', ')}`}
                              </p>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top">
                            {k.sudahAdaDiOpname ? (
                              <span className="inline-block py-1.5 font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                                {k.tglSPKTeks || '-'}
                              </span>
                            ) : (
                              <SpkDateInlineInput
                                isoValue={k.tglSPKISO}
                                onChangeIso={(iso) => updateOverride(k.uid, { tglSPKISO: iso })}
                                onToast={onToast}
                              />
                            )}
                            {k.tglSpkRaw && (
                              <p className="text-[10.5px] text-slate-400 mt-1 truncate max-w-[130px]" title={k.tglSpkRaw}>
                                {`Asal: ${k.tglSpkRaw}`}
                              </p>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top min-w-[180px]">
                            {k.sudahAdaDiOpname ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-bold">
                                  Sudah di OPNAME
                                </span>
                                {k.existingInfo?.rowExcel && (
                                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {`Baris #${k.existingInfo.rowExcel} • Posisi: ${k.existingInfo.posisiAsli || '-'}`}
                                  </p>
                                )}
                              </div>
                            ) : k.peringatan.length > 0 ? (
                              <div className="space-y-1">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                                    k.peringatanKritis
                                      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200'
                                      : 'bg-blue-50 dark:bg-blue-500/15 text-brand-blue'
                                  }`}
                                >
                                  {k.peringatanKritis ? 'Perlu Dilengkapi' : 'Siap (Ada Catatan)'}
                                </span>
                                <ul className="space-y-0.5 text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug">
                                  {k.peringatan.map((p, idx) => (
                                    <li key={idx}>• {p}</li>
                                  ))}
                                </ul>
                              </div>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 text-[10.5px] font-bold">
                                Siap Input
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <datalist id="spk-dl-permohonan">
        {masterPermohonan.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* Modal Pengaturan Kamus Pemetaan PU & Jenis Permohonan SPK */}
      {mappingModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => setMappingModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-kamus-spk-title"
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 rounded-[22px] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2
                  id="modal-kamus-spk-title"
                  className="text-[16px] font-bold text-slate-900 dark:text-slate-100"
                >
                  Kamus Pemetaan Standar OPNAME (Input SPK)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Atur terjemahan nama PU dan jenis kegiatan dari sheet DATA UKUR ke nama baku tab OPNAME.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMappingModalOpen(false)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Tutup
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#162038]">
                  <button
                    type="button"
                    onClick={() => setMappingTab('PU')}
                    className={`h-8 px-3 rounded-lg text-xs font-bold ${
                      mappingTab === 'PU'
                        ? 'bg-white dark:bg-[#10172A] text-brand-blue shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {`Pemetaan PU (${draftSpkConfig.pemetaanPU.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMappingTab('PERMOHONAN')}
                    className={`h-8 px-3 rounded-lg text-xs font-bold ${
                      mappingTab === 'PERMOHONAN'
                        ? 'bg-white dark:bg-[#10172A] text-brand-blue shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {`Pemetaan Permohonan (${draftSpkConfig.pemetaanPermohonan.length})`}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDraftSpkConfig({
                      pemetaanPU: structuredClone(DEFAULT_SPK_PEMETAAN_PU),
                      pemetaanPermohonan: structuredClone(DEFAULT_SPK_PEMETAAN_PERMOHONAN),
                    });
                    onToast('Kamus dikembalikan ke bawaan OPNAME. Klik Simpan untuk menerapkan.');
                  }}
                  className="text-xs font-semibold text-brand-blue hover:underline"
                >
                  Reset Default OPNAME
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-2xl bg-[#F7F9FC] dark:bg-[#162038] border border-slate-200/70 dark:border-slate-700/60">
                <div className="sm:col-span-5">
                  <label className="block text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    {mappingTab === 'PU' ? 'Header / Singkatan di DATA UKUR' : 'Jenis Kegiatan di DATA UKUR'}
                  </label>
                  <input
                    type="text"
                    value={newMentah}
                    onChange={(e) => setNewMentah(e.target.value)}
                    placeholder={mappingTab === 'PU' ? 'Contoh: FILZA' : 'Contoh: Pemecahan Wakaf'}
                    className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    {mappingTab === 'PU' ? 'Nama Baku di OPNAME (H & O)' : 'Jenis Permohonan Baku OPNAME (G)'}
                  </label>
                  <input
                    type="text"
                    list={mappingTab === 'PERMOHONAN' ? 'spk-dl-permohonan' : undefined}
                    value={newStandar}
                    onChange={(e) => setNewStandar(e.target.value)}
                    placeholder={
                      mappingTab === 'PU'
                        ? 'Contoh: NABILA A. FILZANI'
                        : 'Contoh: PEMECAHAN BIDANG WAKAF'
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-white dark:bg-[#10172A] border border-slate-200 dark:border-slate-700/70 text-xs"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="button"
                    onClick={handleTambahAturanMapping}
                    className="w-full h-9 rounded-xl bg-brand-blue hover:bg-brand-blueDark text-white text-xs font-bold"
                  >
                    Tambah
                  </button>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/60 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F7F9FC] dark:bg-[#162038] border-b border-slate-200/70 dark:border-slate-700/60 text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3">Asal (DATA UKUR)</th>
                      <th className="py-2.5 px-3">Standar (OPNAME)</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeMappingList.map((row) => (
                      <tr key={row.mentah}>
                        <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-200">
                          {row.mentah}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {row.standar}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleHapusAturanMapping(row.mentah)}
                            className="text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMappingModalOpen(false)}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700/70 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingConfig}
                onClick={handleSimpanKamus}
                className="h-10 px-5 rounded-xl bg-brand-blue hover:bg-brand-blueDark disabled:opacity-60 text-white text-xs font-bold shadow-blue-glow"
              >
                {savingConfig ? 'Menyimpan...' : 'Simpan Kamus Pemetaan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
