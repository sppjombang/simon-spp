'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'simon-spp-theme';

interface RevealOrigin {
  x: number;
  y: number;
}

interface ThemeContextValue {
  theme: ThemeMode;
  isDark: boolean;
  mounted: boolean;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: (origin?: RevealOrigin) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

interface ViewTransitionLike {
  ready: Promise<void>;
  finished?: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

function applyDomTheme(next: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', next === 'dark');
  root.style.colorScheme = next;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Abaikan jika storage dibatasi browser
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [mounted, setMounted] = useState(false);
  const transitionSeqRef = useRef(0);

  useEffect(() => {
    let initial: ThemeMode = 'light';
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        initial = saved;
      } else if (document.documentElement.classList.contains('dark')) {
        initial = 'dark';
      }
    } catch {
      if (document.documentElement.classList.contains('dark')) {
        initial = 'dark';
      }
    }

    document.documentElement.classList.toggle('dark', initial === 'dark');
    document.documentElement.style.colorScheme = initial;
    setThemeState(initial);
    setMounted(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY) return;
      const next: ThemeMode = e.newValue === 'dark' ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', next === 'dark');
      document.documentElement.style.colorScheme = next;
      setThemeState(next);
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    applyDomTheme(next);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(
    (origin?: RevealOrigin) => {
      const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const doc = typeof document !== 'undefined' ? (document as DocumentWithViewTransition) : null;

      if (doc?.startViewTransition && origin && !prefersReducedMotion) {
        try {
          const root = document.documentElement;
          const seq = ++transitionSeqRef.current;
          const cleanupTransition = () => {
            if (transitionSeqRef.current === seq) {
              root.classList.remove('theme-view-transitioning');
            }
          };

          const transition = doc.startViewTransition(() => {
            root.classList.add('theme-view-transitioning');
            applyDomTheme(next);
            setThemeState(next);
          });

          const { x, y } = origin;
          const endRadius = Math.hypot(
            Math.max(x, window.innerWidth - x),
            Math.max(y, window.innerHeight - y)
          );

          transition.ready
            .then(() => {
              document.documentElement.animate(
                {
                  clipPath: [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${endRadius}px at ${x}px ${y}px)`,
                  ],
                },
                {
                  duration: 480,
                  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  pseudoElement: '::view-transition-new(root)',
                }
              );
            })
            .catch(() => {
              // Fallback diam jika animasi view-transition dibatalkan
              cleanupTransition();
            });

          if (transition.finished) {
            transition.finished.finally(cleanupTransition);
          } else {
            window.setTimeout(cleanupTransition, 550);
          }
          return;
        } catch {
          document.documentElement.classList.remove('theme-view-transitioning');
          // Fallback ke perubahan langsung
        }
      }

      applyDomTheme(next);
      setThemeState(next);
    },
    [theme]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isDark: theme === 'dark',
      mounted,
      setTheme,
      toggleTheme,
    }),
    [theme, mounted, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme harus digunakan di dalam ThemeProvider');
  }
  return ctx;
}
