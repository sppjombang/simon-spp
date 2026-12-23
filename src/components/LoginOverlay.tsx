'use client';

import React, { useEffect } from 'react';
import { ProSignInAnimation } from '@/components/ui/pro-sign-in-animation';
import type { Peran } from '@/types/simon';

interface LoginOverlayProps {
  open: boolean;
  onTutup: () => void;
  onLoginBerhasil: (peran: Peran) => void;
}

function LoginOverlayPortal({
  onTutup,
  onLoginBerhasil,
}: Omit<LoginOverlayProps, 'open'>) {
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onTutup();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onTutup]);

  const handleSubmitCredentials = async ({
    username,
    pin,
  }: {
    username: string;
    pin: string;
  }): Promise<string | null> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, pin }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      peran?: Peran;
      message?: string;
    };
    if (res.ok && data.ok && data.peran === 'ADMIN') {
      onLoginBerhasil('ADMIN');
      return null;
    }
    return data.message || 'Username atau password salah.';
  };

  return (
    <div
      id="login-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Login Admin SIMON SPP"
      className="fixed inset-0 z-50 overflow-y-auto"
    >
      <ProSignInAnimation
        mode="overlay"
        defaultUsername=""
        autoFocusField="username"
        onClose={onTutup}
        onSubmitCredentials={handleSubmitCredentials}
        formId="login-form"
        usernameInputId="login-username"
        pinInputId="login-pin"
        errorMsgId="login-error-msg"
        closeButtonId="btn-close-login-modal"
      />
    </div>
  );
}

export default function LoginOverlay({
  open,
  onTutup,
  onLoginBerhasil,
}: LoginOverlayProps) {
  if (!open) return null;

  return <LoginOverlayPortal onTutup={onTutup} onLoginBerhasil={onLoginBerhasil} />;
}
