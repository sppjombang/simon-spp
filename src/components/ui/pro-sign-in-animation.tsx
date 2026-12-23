'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import SimonLogoMark from '@/components/SimonLogoMark';
import ThemeToggleButton from '@/components/ThemeToggleButton';

const RING_SIZES = [300, 372, 452, 542, 644, 758, 884, 1000] as const;

type IconName = 'user' | 'lock' | 'eye' | 'eye-off' | 'arrow' | 'back' | 'shield' | 'alert';

interface OrbitArcStyle extends React.CSSProperties {
  '--duration': string;
}

export interface ProSignInAnimationProps {
  /** Mode tampilan: halaman penuh `/login` atau layar overlay saat klik tombol Login Admin. */
  mode?: 'page' | 'overlay';
  /** Nilai awal username (mis. `admin` pada `/login`, kosong pada overlay). */
  defaultUsername?: string;
  /** Field yang otomatis difokuskan saat tampilan muncul. */
  autoFocusField?: 'username' | 'pin';
  /** Callback submit kredensial admin; kembalikan pesan galat jika login gagal, atau null/undefined jika berhasil. */
  onSubmitCredentials: (credentials: {
    username: string;
    pin: string;
  }) => Promise<string | null | void>;
  /** Callback menutup overlay (dipakai saat `mode="overlay"`). */
  onClose?: () => void;
  /** Tujuan tautan kembali saat `mode="page"` (default `/`). */
  backHref?: string;
  /** ID HTML opsional untuk menjaga kompatibilitas elemen form & tombol. */
  formId?: string;
  usernameInputId?: string;
  pinInputId?: string;
  errorMsgId?: string;
  closeButtonId?: string;
}

function PortalIcon({
  prefix,
  name,
  className = '',
}: {
  prefix: string;
  name: IconName;
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <use href={`#${prefix}-${name}`} />
    </svg>
  );
}

export function ProSignInAnimation({
  mode = 'page',
  defaultUsername = '',
  autoFocusField = 'username',
  onSubmitCredentials,
  onClose,
  backHref = '/',
  formId = 'login-form',
  usernameInputId = 'login-username',
  pinInputId = 'login-pin',
  errorMsgId = 'login-error-msg',
  closeButtonId = 'btn-close-login-modal',
}: ProSignInAnimationProps) {
  const bgLayerRef = useRef<HTMLDivElement>(null);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const iconPrefix = `simon-floo-${uid}`;
  const arcGradientId = `${iconPrefix}-arc-gradient`;

  const [username, setUsername] = useState<string>(defaultUsername);
  const [pin, setPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [hovering, setHovering] = useState<boolean>(false);
  const [activeField, setActiveField] = useState<'username' | 'pin' | null>(autoFocusField);

  useEffect(() => {
    const bgLayer = bgLayerRef.current;
    if (!bgLayer) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let frame = 0;
    let px = 0;
    let py = 0;
    let targetX = 0;
    let targetY = 0;

    const animate = () => {
      px += (targetX - px) * 0.06;
      py += (targetY - py) * 0.06;

      bgLayer.style.setProperty('--tx', `${(px * -14).toFixed(2)}px`);
      bgLayer.style.setProperty('--ty', `${(py * -10).toFixed(2)}px`);

      if (Math.abs(targetX - px) > 0.001 || Math.abs(targetY - py) > 0.001) {
        frame = window.requestAnimationFrame(animate);
      } else {
        frame = 0;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (window.innerWidth <= 0 || window.innerHeight <= 0) return;
      targetX = (event.clientX / window.innerWidth) * 2 - 1;
      targetY = (event.clientY / window.innerHeight) * 2 - 1;
      if (!frame) {
        frame = window.requestAnimationFrame(animate);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const u = username.trim().toLowerCase();
    const p = pin.trim();
    if (!u || !p) {
      setErrorMsg('Masukkan ID Admin dan Kata Sandi / PIN terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const err = await onSubmitCredentials({ username: u, pin: p });
      if (err) {
        setErrorMsg(err);
      } else {
        setPin('');
      }
    } catch {
      setErrorMsg('Gagal terhubung ke server autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`floo-signin ${hovering || submitting ? 'is-hovering' : ''} ${
        mode === 'overlay' ? 'floo-signin-overlay' : ''
      }`}
    >
      {/* Definisi simbol ikon SVG */}
      <svg className="floo-defs" aria-hidden="true">
        <symbol id={`${iconPrefix}-user`} viewBox="0 0 24 24">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
            <circle cx="12" cy="8" r="4" />
            <path d="M5 20C5 16.6863 8.13401 14 12 14C15.866 14 19 16.6863 19 20" />
          </g>
        </symbol>

        <symbol id={`${iconPrefix}-lock`} viewBox="0 0 24 24">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
            <path d="M8 21H16C18.8284 21 20.2426 21 21.1213 20.1213C22 19.2426 22 17.8284 22 15C22 12.1716 22 10.7574 21.1213 9.87868C20.2426 9 18.8284 9 16 9H8C5.17157 9 3.75736 9 2.87868 9.87868C2 10.7574 2 12.1716 2 15C2 17.8284 2 19.2426 2.87868 20.1213C3.75736 21 5.17157 21 8 21Z" />
            <path d="M12 13.5V16.8M7 9V7.5C7 4.46243 9.23858 2 12 2C14.7614 2 17 4.46243 17 7.5V9" />
          </g>
        </symbol>

        <symbol id={`${iconPrefix}-eye`} viewBox="0 0 24 24">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
            <path d="M12 5C7.81811 5 4.97196 7.18712 3.27489 9.11629C2.42496 10.0825 2 10.5655 2 12C2 13.4345 2.42496 13.9175 3.27489 14.8837C4.97196 16.8129 7.81811 19 12 19C16.1819 19 19.028 16.8129 20.7251 14.8837C21.575 13.9175 22 13.4345 22 12C22 10.5655 21.575 10.0825 20.7251 9.11629C19.028 7.18712 16.1819 5 12 5Z" />
            <circle cx="12" cy="12" r="3" />
          </g>
        </symbol>

        <symbol id={`${iconPrefix}-eye-off`} viewBox="0 0 24 24">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
            <path d="M3 3L21 21" />
            <path d="M10.584 10.587A2.999 2.999 0 0013.414 13.417" />
            <path d="M9.88 5.24A10.42 10.42 0 0112 5C16.18 5 19.03 7.19 20.73 9.12C21.58 10.08 22 10.57 22 12C22 13.15 21.72 13.68 21.15 14.37" />
            <path d="M6.42 6.42C4.76 7.5 3.63 8.71 3.27 9.12C2.42 10.08 2 10.57 2 12C2 13.43 2.42 13.92 3.27 14.88C4.97 16.81 7.82 19 12 19C13.79 19 15.38 18.6 16.75 17.95" />
          </g>
        </symbol>

        <symbol id={`${iconPrefix}-arrow`} viewBox="0 0 24 24">
          <path
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
            d="M4 12H20M14 18L20 12L14 6"
          />
        </symbol>

        <symbol id={`${iconPrefix}-back`} viewBox="0 0 24 24">
          <path
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
            d="M20 12H4M10 18L4 12L10 6"
          />
        </symbol>

        <symbol id={`${iconPrefix}-shield`} viewBox="0 0 24 24">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
            <path d="M12 3L19 6V11.2C19 15.6 16.05 19.45 12 21C7.95 19.45 5 15.6 5 11.2V6L12 3Z" />
            <path d="M9.2 12.1L11.1 14L15 10" />
          </g>
        </symbol>

        <symbol id={`${iconPrefix}-alert`} viewBox="0 0 24 24">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8V12.5M12 16H12.01" />
          </g>
        </symbol>
      </svg>

      {/* Pendar & cincin portal animasi (terisolasi dari form agar paralaks tidak memicu recalc) */}
      <div ref={bgLayerRef} className="portal-bg" aria-hidden="true">
        <div className="glow" />

        <svg className="rings" viewBox="0 0 2000 2000">
          <defs>
            <linearGradient
              id={arcGradientId}
              gradientUnits="userSpaceOnUse"
              x1="300"
              y1="300"
              x2="1700"
              y2="1700"
            >
              <stop style={{ stopColor: 'var(--floo-arc-1)' }} />
              <stop offset="0.54" style={{ stopColor: 'var(--floo-arc-2)' }} />
              <stop offset="1" style={{ stopColor: 'var(--floo-arc-3)' }} />
            </linearGradient>
          </defs>

          <circle className="wave" cx="1000" cy="1000" r="300" />
          <circle className="wave wave-b" cx="1000" cy="1000" r="300" />

          {RING_SIZES.map((radius, index) => {
            const length = 9 + (index % 3) * 5;
            const arcStyle: OrbitArcStyle = {
              '--duration': `${38 + index * 12}s`,
              animationDelay: `${-index * 7.3}s`,
            };

            return (
              <React.Fragment key={radius}>
                <circle className="base" cx="1000" cy="1000" r={radius} />
                <circle
                  className={`arc ${index % 2 ? 'reverse' : ''}`}
                  cx="1000"
                  cy="1000"
                  r={radius}
                  pathLength={100}
                  stroke={`url(#${arcGradientId})`}
                  strokeDasharray={`${length} ${100 - length}`}
                  style={arcStyle}
                />
              </React.Fragment>
            );
          })}
        </svg>
      </div>

      {/* Header Portal SIMON SPP */}
      <header className="top">
        <div className="brand-lockup">
          <div className="brand-emblem">
            <SimonLogoMark variant="dark-bg" className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="brand-name">SIMON SPP</span>
            <span className="brand-inst">ATR/BPN Kab. Jombang</span>
          </div>
        </div>

        <div className="top-actions">
          <ThemeToggleButton size="sm" />
          {mode === 'overlay' && onClose ? (
            <button
              type="button"
              id={closeButtonId}
              onClick={onClose}
              className="portal-back-btn"
              aria-label="Tutup Login Admin"
            >
              <PortalIcon prefix={iconPrefix} name="back" className="w-4 h-4" />
              <span>Kembali</span>
            </button>
          ) : (
            <Link href={backHref} className="portal-back-btn">
              <PortalIcon prefix={iconPrefix} name="back" className="w-4 h-4" />
              <span className="hidden sm:inline">Kembali ke Beranda</span>
              <span className="sm:hidden">Beranda</span>
            </Link>
          )}
        </div>
      </header>

      {/* Form Login Admin SIMON */}
      <main className="col">
        <div className="portal-card">
          {/* Emblem SIMON SPP dengan animasi rotasi masuk h1/h2 */}
          <div className="mark-wrap rise rise-1">
            <svg
              className="mark"
              viewBox="0 0 288 288"
              fill="none"
              role="img"
              aria-label="Logo SIMON SPP"
            >
              <rect className="h2" width="288" height="288" rx="74" fill="#090C1B" />
              <g
                className="h1"
                fill="none"
                stroke="#FAFAFA"
                strokeWidth="17"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M236 126V214c0 8-6 14-14 14H66c-8 0-14-6-14-14V80c0-4 3-8 8-8h54c4 0 8 2 10 5l13 18h86c7 0 13 5 13 11" />
                <path d="M236 126H118c-9 0-16 7-16 16s7 16 16 16h54c9 0 16 7 16 16s-7 16-16 16H96" />
              </g>
              <circle className="h1" cx="84" cy="190" r="13.5" fill="#E5A000" />
            </svg>
          </div>

          <h1 className="portal-title rise rise-2">Login Admin SIMON</h1>
          <p className="sub rise rise-3">
            Masuk untuk mengelola berkas OPNAME, impor Excel, dan sinkronisasi Sheets.
          </p>

          <form id={formId} onSubmit={handleSubmit} className="portal-form" noValidate>
            <div className="field-group rise rise-4">
              <label htmlFor={usernameInputId} className="field-label">
                ID Admin / Username
              </label>
              <div className={`field ${activeField === 'username' ? 'field-active' : ''}`}>
                <PortalIcon prefix={iconPrefix} name="user" className="ic" />
                <input
                  id={usernameInputId}
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  onFocus={() => setActiveField('username')}
                  onBlur={() => setActiveField((curr) => (curr === 'username' ? null : curr))}
                  placeholder="Masukkan ID admin..."
                  required
                  autoFocus={autoFocusField === 'username'}
                  autoComplete="username"
                  disabled={submitting}
                  className="field-input"
                />
              </div>
            </div>

            <div className="field-group rise rise-5">
              <label htmlFor={pinInputId} className="field-label">
                Kata Sandi / PIN
              </label>
              <div className={`field ${activeField === 'pin' ? 'field-active' : ''}`}>
                <PortalIcon prefix={iconPrefix} name="lock" className="ic" />
                <input
                  id={pinInputId}
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  onFocus={() => setActiveField('pin')}
                  onBlur={() => setActiveField((curr) => (curr === 'pin' ? null : curr))}
                  placeholder="Masukkan kata sandi atau PIN..."
                  required
                  autoFocus={autoFocusField === 'pin'}
                  autoComplete="current-password"
                  disabled={submitting}
                  className="field-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPin}
                  disabled={submitting}
                  className="eye-btn"
                >
                  <PortalIcon
                    prefix={iconPrefix}
                    name={showPin ? 'eye-off' : 'eye'}
                    className="ic eye"
                  />
                </button>
              </div>
            </div>

            {errorMsg && (
              <div id={errorMsgId} role="alert" className="portal-error rise">
                <PortalIcon prefix={iconPrefix} name="alert" className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              className="primary rise rise-6"
              type="submit"
              disabled={submitting}
              onPointerEnter={() => setHovering(true)}
              onPointerLeave={() => setHovering(false)}
              onFocus={() => setHovering(true)}
              onBlur={() => setHovering(false)}
            >
              {submitting ? (
                <>
                  <span className="portal-spinner" aria-hidden="true" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <span>Masuk Dashboard Admin</span>
                  <PortalIcon prefix={iconPrefix} name="arrow" className="btn-arrow" />
                </>
              )}
            </button>

            <div className="portal-note rise rise-7">
              <PortalIcon prefix={iconPrefix} name="shield" className="w-4 h-4 shrink-0 text-[#257CFF] dark:text-sky-400" />
              <span>Akses khusus Admin Seksi SPP</span>
            </div>
          </form>
        </div>
      </main>

      {/* Footer Portal */}
      <footer className="foot">
        <div className="foot-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/logo-atrbpn.png"
            alt="Logo Kementerian ATR/BPN"
            className="w-5 h-5 object-contain shrink-0"
          />
          <span>Kantor Pertanahan Kabupaten Jombang</span>
        </div>
        <nav className="foot-nav" aria-label="Tautan cepat portal">
          {mode === 'overlay' && onClose ? (
            <button type="button" onClick={onClose} className="foot-link">
              Tutup Portal (Esc)
            </button>
          ) : (
            <>
              <Link href="/" className="foot-link">
                Beranda
              </Link>
              <Link href="/pantau" className="foot-link">
                Pantau Berkas
              </Link>
            </>
          )}
        </nav>
      </footer>
    </div>
  );
}

/** Alias ekspor kompatibel dengan konvensi 21st.dev (`import { Component } from "@/components/ui/pro-sign-in-animation"`). */
export const Component = ProSignInAnimation;

export default ProSignInAnimation;
