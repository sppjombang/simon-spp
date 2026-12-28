'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppShell, type ShellMeta } from '@/components/AppShell';
import DataLoadErrorCard from '@/components/DataLoadErrorCard';
import PerubahanCompareModal from '@/components/PerubahanCompareModal';
import PerubahanView from '@/components/PerubahanView';
import { RETENSI_RIWAYAT_HARI } from '@/lib/change-diff';
import { invalidateClientDataCache } from '@/lib/client-data-cache';
import { batasRetensiAuditWib } from '@/lib/time-wib';
import type {
  AksiPerubahanKelola,
  RingkasanPerubahanHari,
  RingkasanPerubahanPeriode,
  RiwayatPerubahanItem,
  SheetSyncStatusResult,
} from '@/types/simon';

interface PerubahanApiResponse {
  ok: boolean;
  items: RiwayatPerubahanItem[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  retensiHari: number;
  hariIniWib: string;
  batasMulaiWib: string;
  dari: string;
  sampai: string;
  ringkasan: RingkasanPerubahanPeriode;
  ringkasanPerHari: RingkasanPerubahanHari[];
  shellMeta?: ShellMeta;
  message?: string;
}

const EMPTY_RINGKASAN: RingkasanPerubahanPeriode = {
  total: 0,
  berkasUnik: 0,
  ditambah: 0,
  diubah: 0,
  dihapus: 0,
};

export default function AdminPerubahanPage() {
  const router = useRouter();
  const { setShellMeta, showToast } = useAppShell();

  const initialBounds = useMemo(() => batasRetensiAuditWib(RETENSI_RIWAYAT_HARI), []);

  const [dari, setDari] = useState(initialBounds.cutoffDateISO);
  const [sampai, setSampai] = useState(initialBounds.hariIniISO);
  const [aksi, setAksi] = useState<'ALL' | AksiPerubahanKelola>('ALL');
  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [items, setItems] = useState<RiwayatPerubahanItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [retensiHari, setRetensiHari] = useState(RETENSI_RIWAYAT_HARI);
  const [hariIniWib, setHariIniWib] = useState(initialBounds.hariIniISO);
  const [batasMulaiWib, setBatasMulaiWib] = useState(initialBounds.cutoffDateISO);
  const [ringkasan, setRingkasan] = useState<RingkasanPerubahanPeriode>(EMPTY_RINGKASAN);
  const [ringkasanPerHari, setRingkasanPerHari] = useState<RingkasanPerubahanHari[]>([]);

  const [loadedKey, setLoadedKey] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);

  // State Modal Perbandingan & Undo
  const [compareState, setCompareState] = useState<{
    item: RiwayatPerubahanItem;
    newerChangeCount: number;
    startInUndoConfirm: boolean;
  } | null>(null);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryText.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [queryText]);

  const activeQueryKey = `${dari}|${sampai}|${aksi}|${debouncedQuery}|${reloadTick}`;
  const isLoading = !errorMsg && loadedKey !== activeQueryKey;

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const params = new URLSearchParams({
      dari,
      sampai,
      aksi,
      page: '1',
      limit: '50',
    });
    if (debouncedQuery) params.set('q', debouncedQuery);

    (async () => {
      try {
        const res = await fetch(`/api/admin/perubahan?${params.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as PerubahanApiResponse | null;
        if (controller.signal.aborted) return;

        if (!res.ok || !data?.ok) {
          setErrorMsg(data?.message || `Gagal memuat History Perubahan (HTTP ${res.status}).`);
          setErrorStatus(res.status);
          return;
        }

        setItems(data.items || []);
        setTotal(data.total || 0);
        setPage(1);
        setHasMore(Boolean(data.hasMore));
        setRetensiHari(data.retensiHari || RETENSI_RIWAYAT_HARI);
        setHariIniWib(data.hariIniWib || initialBounds.hariIniISO);
        setBatasMulaiWib(data.batasMulaiWib || initialBounds.cutoffDateISO);
        setRingkasan(data.ringkasan || EMPTY_RINGKASAN);
        setRingkasanPerHari(data.ringkasanPerHari || []);
        if (data.shellMeta) setShellMeta(data.shellMeta);
        setErrorMsg(null);
        setErrorStatus(undefined);
        setLoadedKey(activeQueryKey);
      } catch (err) {
        if (controller.signal.aborted) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal memuat History Perubahan dari server.'
        );
        setErrorStatus(undefined);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [
    dari,
    sampai,
    aksi,
    debouncedQuery,
    reloadTick,
    activeQueryKey,
    initialBounds.cutoffDateISO,
    initialBounds.hariIniISO,
    setShellMeta,
  ]);

  const handleMuatLebihBanyak = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const nextPage = page + 1;
    const params = new URLSearchParams({
      dari,
      sampai,
      aksi,
      page: String(nextPage),
      limit: '50',
    });
    if (debouncedQuery) params.set('q', debouncedQuery);

    try {
      const res = await fetch(`/api/admin/perubahan?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as PerubahanApiResponse | null;
      if (res.ok && data?.ok) {
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const merged = [...prev];
          for (const it of data.items || []) {
            if (!seen.has(it.id)) merged.push(it);
          }
          return merged;
        });
        setTotal(data.total || 0);
        setPage(nextPage);
        setHasMore(Boolean(data.hasMore));
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleConfirmUndo = async (item: RiwayatPerubahanItem) => {
    setUndoing(true);
    try {
      const res = await fetch(`/api/admin/perubahan/${item.id}/undo`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        sheetSync?: SheetSyncStatusResult;
        shellMeta?: ShellMeta;
      } | null;

      if (!res.ok || !data?.ok) {
        showToast(data?.message || 'Gagal melakukan Undo perubahan.');
        return;
      }

      invalidateClientDataCache();
      if (data.shellMeta) setShellMeta(data.shellMeta);

      const syncInfo = data.sheetSync?.attempted
        ? data.sheetSync.ok
          ? ' (Google Sheets tersinkron)'
          : ' (Sheets belum tersinkron)'
        : '';
      showToast(`${data.message || 'Perubahan berhasil di-Undo.'}${syncInfo}`);
      setCompareState(null);
      setReloadTick((n) => n + 1);
    } catch {
      showToast('Terjadi kendala koneksi saat membatalkan perubahan.');
    } finally {
      setUndoing(false);
    }
  };

  if (errorMsg && items.length === 0) {
    return (
      <DataLoadErrorCard
        title="Gagal memuat History Perubahan"
        message={errorMsg}
        status={errorStatus}
        onRetry={() => {
          setErrorMsg(null);
          setReloadTick((n) => n + 1);
        }}
      />
    );
  }

  return (
    <>
      <PerubahanView
        items={items}
        total={total}
        hasMore={hasMore}
        loading={isLoading}
        loadingMore={loadingMore}
        retensiHari={retensiHari}
        hariIniWib={hariIniWib}
        batasMulaiWib={batasMulaiWib}
        dari={dari}
        sampai={sampai}
        aksi={aksi}
        queryText={queryText}
        ringkasan={ringkasan}
        ringkasanPerHari={ringkasanPerHari}
        onChangeRentang={(nextDari, nextSampai) => {
          setErrorMsg(null);
          setDari(nextDari);
          setSampai(nextSampai);
        }}
        onChangeAksi={(nextAksi) => {
          setErrorMsg(null);
          setAksi(nextAksi);
        }}
        onChangeQueryText={(q) => {
          setErrorMsg(null);
          setQueryText(q);
        }}
        onResetFilter={() => {
          setErrorMsg(null);
          setDari(batasMulaiWib);
          setSampai(hariIniWib);
          setAksi('ALL');
          setQueryText('');
          setDebouncedQuery('');
        }}
        onMuatUlang={() => {
          setErrorMsg(null);
          setReloadTick((n) => n + 1);
        }}
        onMuatLebihBanyak={handleMuatLebihBanyak}
        onKembaliKelola={() => router.push('/admin/kelola')}
        onLihatBerkas={(berkasLabel) => {
          router.push(`/admin/pantau?q=${encodeURIComponent(berkasLabel)}`);
        }}
        onBukaPerbandingan={(item, options) => {
          setCompareState({
            item,
            newerChangeCount: options?.newerChangeCount ?? 0,
            startInUndoConfirm: Boolean(options?.startInUndoConfirm),
          });
        }}
      />

      <PerubahanCompareModal
        item={compareState?.item ?? null}
        newerChangeCount={compareState?.newerChangeCount ?? 0}
        startInUndoConfirm={compareState?.startInUndoConfirm ?? false}
        undoing={undoing}
        onClose={() => {
          if (!undoing) setCompareState(null);
        }}
        onConfirmUndo={handleConfirmUndo}
        onLihatBerkas={(berkasLabel) => {
          setCompareState(null);
          router.push(`/admin/pantau?q=${encodeURIComponent(berkasLabel)}`);
        }}
      />
    </>
  );
}
