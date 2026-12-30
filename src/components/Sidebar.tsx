'use client';

import React from 'react';
import SimonLogoMark from '@/components/SimonLogoMark';
import { useTheme } from '@/components/ThemeProvider';
import ThemeToggleButton from '@/components/ThemeToggleButton';
import { AKUN_PERAN } from '@/data/constants';
import type { HalamanAktif, Peran } from '@/types/simon';

interface SidebarProps {
  peran: Peran;
  desktopFixed: boolean;
  halamanAktif: HalamanAktif;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onPindahHalaman: (halaman: HalamanAktif) => void;
  onKembaliKeUtama: () => void;
  onBukaLoginAdmin: () => void;
  onKeluarSesi: () => void;
}

export default function Sidebar({
  peran,
  desktopFixed,
  halamanAktif,
  mobileOpen,
  onCloseMobile,
  onPindahHalaman,
  onKembaliKeUtama,
  onBukaLoginAdmin,
  onKeluarSesi,
}: SidebarProps) {
  const info = AKUN_PERAN[peran];
  const { isDark } = useTheme();

  const getBtnClass = (halaman: HalamanAktif) =>
    halamanAktif === halaman
      ? 'nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13px] font-semibold bg-brand-blue text-white shadow-blue-glow transition-smooth'
      : 'nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13px] font-medium text-slate-300/85 hover:text-white hover:bg-white/5 transition-smooth';

  return (
    <>
      {mobileOpen && (
        <div
          id="mobile-sidebar-backdrop"
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[38] xl:hidden"
        />
      )}

      <aside
        id="left-sidebar"
        className={`fixed top-0 left-0 h-screen w-[248px] shrink-0 bg-navy-950 text-white flex flex-col justify-between select-none z-40 transition-smooth ${
          desktopFixed ? 'xl:sticky xl:translate-x-0' : 'xl:hidden'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex-1 min-h-0 overflow-y-auto pb-3">
          <button
            type="button"
            onClick={onKembaliKeUtama}
            title="Kembali ke Beranda SIMON SPP"
            className="w-full h-[76px] px-5 flex items-center gap-3 border-b border-white/[0.07] hover:bg-white/[0.03] transition-smooth text-left group"
          >
            <SimonLogoMark
              variant="dark-bg"
              className="w-8 h-8 shrink-0 group-hover:scale-105 transition-transform"
            />
            <div className="min-w-0">
              <span className="block font-display font-extrabold text-[17px] tracking-[0.14em] text-white leading-tight">
                SIMON SPP
              </span>
              <span className="block text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#E5A000] mt-0.5">
                ATR/BPN Kab. Jombang
              </span>
            </div>
          </button>

          <div className="px-3.5 pt-4">
            <p className="px-3 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400/80 mb-2">
              MENU UTAMA
            </p>
            <nav className="space-y-1" id="sidebar-nav">
              <button
                type="button"
                onClick={() => onPindahHalaman('beranda')}
                id="nav-beranda"
                className={getBtnClass('beranda')}
              >
                <span className="flex items-center gap-3.5">
                  <svg
                    className="w-[18px] h-[18px]"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.1"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                    />
                  </svg>
                  <span>Beranda</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onPindahHalaman('pantau')}
                id="nav-pantau"
                className={getBtnClass('pantau')}
              >
                <span className="flex items-center gap-3.5">
                  <svg
                    className="w-[18px] h-[18px]"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.1"
                  >
                    <rect x="3" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="14" width="7" height="7" rx="1.5" />
                    <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  </svg>
                  <span>Pantau Berkas</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onPindahHalaman('rekap')}
                id="nav-rekap"
                className={getBtnClass('rekap')}
              >
                <span className="flex items-center gap-3.5">
                  <svg
                    className="w-[18px] h-[18px] opacity-85"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                    />
                  </svg>
                  <span>Rekap &amp; Tunggakan</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onPindahHalaman('peta')}
                id="nav-peta"
                className={getBtnClass('peta')}
              >
                <span className="flex items-center gap-3.5">
                  <svg
                    className="w-[18px] h-[18px] opacity-85"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 4.5 3.5 7v12.5L9 17l6 2.5 5.5-2.5V4.5L15 7Z"
                    />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 4.5V17M15 7v12.5" />
                  </svg>
                  <span>Peta Desa</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onPindahHalaman('grafik')}
                id="nav-grafik"
                className={getBtnClass('grafik')}
              >
                <span className="flex items-center gap-3.5">
                  <svg
                    className="w-[18px] h-[18px] opacity-85"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 3v18h18M7 14l4-4 4 4 5-6"
                    />
                  </svg>
                  <span>Grafik &amp; Tren</span>
                </span>
              </button>
            </nav>

            {peran === 'ADMIN' && (
              <>
                <div className="my-3.5 border-t border-white/[0.08] mx-3" />

                <p className="px-3 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400/80 mb-2">
                  MENU ADMIN
                </p>
                <nav className="space-y-1">
                  <button
                    type="button"
                    onClick={() => onPindahHalaman('kelola')}
                    id="nav-kelola"
                    className={getBtnClass('kelola')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                        />
                      </svg>
                      <span>Kelola Berkas</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPindahHalaman('spk')}
                    id="nav-spk"
                    className={getBtnClass('spk')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                        />
                      </svg>
                      <span>Input SPK (Data Ukur)</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPindahHalaman('unggah')}
                    id="nav-unggah"
                    className={getBtnClass('unggah')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M16 8l-4-4m0 0L8 8m4-4v12"
                        />
                      </svg>
                      <span>Impor Excel / Sheets</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPindahHalaman('riwayat')}
                    id="nav-riwayat"
                    className={getBtnClass('riwayat')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                      <span>Riwayat Versi</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPindahHalaman('perubahan')}
                    id="nav-perubahan"
                    className={getBtnClass('perubahan')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                        />
                      </svg>
                      <span>History Perubahan</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPindahHalaman('atur')}
                    id="nav-atur"
                    className={getBtnClass('atur')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                        />
                      </svg>
                      <span>Atur Status &amp; Nama</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPindahHalaman('kolom')}
                    id="nav-kolom"
                    className={getBtnClass('kolom')}
                  >
                    <span className="flex items-center gap-3.5">
                      <svg
                        className="w-[18px] h-[18px] opacity-80"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <rect x="3" y="4" width="18" height="16" rx="2.5" />
                        <path strokeLinecap="round" d="M9 4v16M15 4v16" />
                      </svg>
                      <span>Tampilan Kolom</span>
                    </span>
                  </button>
                </nav>
              </>
            )}
          </div>
        </div>

        <div className="shrink-0 p-3.5 border-t border-white/[0.07] space-y-2 bg-navy-950">
          <div className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Tema Tampilan
              </p>
              <p className="text-[12px] font-semibold text-white truncate">
                {isDark ? 'Mode Gelap' : 'Mode Terang'}
              </p>
            </div>
            <ThemeToggleButton size="sm" />
          </div>
          <div className="p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center gap-3">
            <div className="relative shrink-0">
              <div
                id="sidebar-avatar-initials"
                className="w-10 h-10 rounded-full bg-brand-blue text-white font-bold text-xs flex items-center justify-center ring-2 ring-white/80"
              >
                {info.inisial}
              </div>
              <span
                id="sidebar-role-dot"
                className={`w-2.5 h-2.5 rounded-full ${info.warnaDot} ring-2 ring-navy-950 absolute bottom-0 right-0`}
              />
            </div>
            <div className="min-w-0">
              <p id="sidebar-officer-name" className="text-[13px] font-semibold text-white truncate">
                {info.nama}
              </p>
              <p id="sidebar-role-label" className="text-[11px] text-blue-300 truncate">
                {info.label}
              </p>
            </div>
          </div>
          {peran === 'ADMIN' ? (
            <button
              id="btn-sidebar-logout-admin"
              type="button"
              onClick={onKeluarSesi}
              className="w-full py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-400/30 text-xs font-semibold text-slate-300 hover:text-white flex items-center justify-center gap-2 transition-smooth"
            >
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              <span>Keluar Admin</span>
            </button>
          ) : (
            <button
              id="btn-sidebar-login-admin"
              type="button"
              onClick={onBukaLoginAdmin}
              className="w-full py-2 px-3 rounded-xl bg-brand-blue/90 hover:bg-brand-blue text-xs font-semibold text-white flex items-center justify-center gap-2 transition-smooth shadow-blue-glow"
            >
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
              <span>Login Admin</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
