'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { normalisasiNamaTeks } from '@/lib/berkas-engine';

export function gayaChipPosisiDropdown(nilai: string): string {
  const norm = normalisasiNamaTeks(nilai || '');
  if (!norm) {
    return 'text-slate-400 dark:text-slate-500 font-medium';
  }
  if (norm === 'SELESAI') {
    return 'bg-[#11734B] text-white';
  }
  if (norm === '307') {
    return 'bg-[#0A53A8] text-white';
  }
  if (norm === 'DISURATI') {
    return 'bg-[#FAD2CF] text-[#B10202] dark:bg-[#FAD2CF] dark:text-[#990000]';
  }
  if (norm === 'DITUTUP') {
    return 'bg-[#B10202] text-white';
  }
  if (norm === 'ERROR') {
    return 'bg-[#4DD0E1] text-slate-900';
  }
  if (norm === 'LOKET') {
    return 'bg-[#FFE599] text-[#3D2E0F]';
  }
  if (norm === 'SP BA' || /^SP[\s./-]*BA$/.test(norm)) {
    return 'bg-[#D4ED31] text-[#2E3A0A]';
  }
  return 'bg-[#E8EAED] text-[#202124] dark:bg-slate-700/80 dark:text-slate-100';
}

export interface PosisiChipSelectProps {
  id?: string;
  value: string;
  options: string[];
  onChange: (nextVal: string) => void;
  size?: 'sm' | 'md';
  allowEmpty?: boolean;
  emptyLabel?: string;
  ariaLabel?: string;
}

interface MenuCoords {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
}

function ensureOptionVisible_(
  menuEl: HTMLElement | null,
  optEl: HTMLElement | null,
  center = false
) {
  if (!menuEl || !optEl) return;
  const menuRect = menuEl.getBoundingClientRect();
  const optRect = optEl.getBoundingClientRect();
  const optTop = optRect.top - menuRect.top + menuEl.scrollTop;
  const optHeight = optRect.height;
  const menuHeight = menuEl.clientHeight;

  if (center) {
    menuEl.scrollTop = Math.max(0, optTop - (menuHeight - optHeight) / 2);
    return;
  }

  const currentTop = menuEl.scrollTop;
  const currentBottom = currentTop + menuHeight;
  const optBottom = optTop + optHeight;
  if (optTop < currentTop) {
    menuEl.scrollTop = optTop;
  } else if (optBottom > currentBottom) {
    menuEl.scrollTop = optBottom - menuHeight;
  }
}

export default function PosisiChipSelect({
  id,
  value,
  options,
  onChange,
  size = 'md',
  allowEmpty = true,
  emptyLabel = '(Kosong)',
  ariaLabel,
}: PosisiChipSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const cleanVal = String(value || '').trim();

  const allOptions = useMemo(() => {
    const items = options.map((o) => ({ value: o, label: o }));
    if (allowEmpty) {
      return [{ value: '', label: emptyLabel }, ...items];
    }
    return items;
  }, [options, allowEmpty, emptyLabel]);

  const computeCoords = (): MenuCoords | null => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return null;
    const rect = el.getBoundingClientRect();
    const winW = window.innerWidth || 1024;
    const winH = window.innerHeight || 768;
    const width = Math.min(Math.max(rect.width, 196), winW - 16);
    const left = Math.min(Math.max(rect.left, 8), Math.max(8, winW - width - 8));
    const spaceBelow = winH - rect.bottom;
    const spaceAbove = rect.top;
    const openAbove = spaceBelow < 285 && spaceAbove > spaceBelow;

    if (openAbove) {
      return {
        left,
        width,
        bottom: winH - rect.top + 6,
        maxHeight: Math.max(140, Math.min(280, spaceAbove - 12)),
      };
    }
    return {
      left,
      width,
      top: rect.bottom + 6,
      maxHeight: Math.max(140, Math.min(280, spaceBelow - 12)),
    };
  };

  const selectedIdx = useMemo(
    () => allOptions.findIndex((o) => o.value === cleanVal),
    [allOptions, cleanVal]
  );

  const allOptionsRef = useRef(allOptions);
  const cleanValRef = useRef(cleanVal);
  const onChangeRef = useRef(onChange);
  const selectedIdxRef = useRef(selectedIdx);
  const activeIdxRef = useRef(activeIdx);
  allOptionsRef.current = allOptions;
  cleanValRef.current = cleanVal;
  onChangeRef.current = onChange;
  selectedIdxRef.current = selectedIdx;
  activeIdxRef.current = activeIdx;

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const nextCoords = computeCoords();
    if (!nextCoords) return;
    setCoords(nextCoords);
    setActiveIdx(selectedIdx >= 0 ? selectedIdx : 0);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => {
      const targetIdx = selectedIdxRef.current >= 0 ? selectedIdxRef.current : 0;
      ensureOptionVisible_(menuRef.current, optionRefs.current[targetIdx], true);
    });

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const onWindowScroll = (e: Event) => {
      const target = e.target;
      if (
        menuRef.current &&
        (target === menuRef.current || (target instanceof Node && menuRef.current.contains(target)))
      ) {
        return;
      }
      setOpen(false);
    };

    const onWindowResize = () => setOpen(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      const opts = allOptionsRef.current;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((prev) => {
          const next = Math.min(opts.length - 1, prev + 1);
          activeIdxRef.current = next;
          ensureOptionVisible_(menuRef.current, optionRefs.current[next], false);
          return next;
        });
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((prev) => {
          const next = Math.max(0, prev - 1);
          activeIdxRef.current = next;
          ensureOptionVisible_(menuRef.current, optionRefs.current[next], false);
          return next;
        });
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = opts[activeIdxRef.current];
        if (chosen && chosen.value !== cleanValRef.current) {
          onChangeRef.current(chosen.value);
        }
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('scroll', onWindowScroll, true);
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('scroll', onWindowScroll, true);
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const triggerSizeClass =
    size === 'sm'
      ? 'min-h-[32px] py-1 px-2 rounded-lg bg-[#F7F9FC] dark:bg-[#162038]'
      : 'h-10 px-2.5 rounded-xl bg-white dark:bg-[#10172A]';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={toggleOpen}
        className={`w-full border border-slate-200 dark:border-slate-700/70 flex items-center justify-between gap-2 focus:outline-none focus:border-brand-blue cursor-pointer transition-smooth ${triggerSizeClass}`}
      >
        <span className="min-w-0 flex items-center">
          {cleanVal ? (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold leading-5 max-w-full truncate ${gayaChipPosisiDropdown(
                cleanVal
              )}`}
            >
              {cleanVal}
            </span>
          ) : (
            <span className={`text-xs truncate ${gayaChipPosisiDropdown('')}`}>
              {emptyLabel}
            </span>
          )}
        </span>
        <svg
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel || 'Daftar Posisi'}
            style={{
              left: `${Math.round(coords.left)}px`,
              width: `${Math.round(coords.width)}px`,
              maxHeight: `${Math.round(coords.maxHeight)}px`,
              ...(coords.top !== undefined ? { top: `${Math.round(coords.top)}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${Math.round(coords.bottom)}px` } : {}),
            }}
            className="fixed z-[95] bg-white dark:bg-[#131C33] rounded-xl shadow-2xl border border-slate-200/90 dark:border-slate-700/70 py-1.5 overflow-y-auto overscroll-contain"
          >
            {allOptions.map((opt, idx) => {
              const isSelected = opt.value === cleanVal;
              const isActive = idx === activeIdx;
              return (
                <button
                  key={`${opt.value || '__EMPTY__'}-${idx}`}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    if (opt.value !== cleanVal) {
                      onChange(opt.value);
                    }
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors ${
                    isActive
                      ? 'bg-slate-100/90 dark:bg-white/10'
                      : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
                  }`}
                >
                  {opt.value ? (
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold leading-5 max-w-full truncate ${gayaChipPosisiDropdown(
                        opt.value
                      )}`}
                    >
                      {opt.label}
                    </span>
                  ) : (
                    <span className={`text-xs px-1 ${gayaChipPosisiDropdown('')}`}>
                      {opt.label}
                    </span>
                  )}
                  {isSelected && (
                    <svg
                      className="w-3.5 h-3.5 text-brand-blue shrink-0"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
