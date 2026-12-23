'use client';

import React, { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ProSignInAnimation } from '@/components/ui/pro-sign-in-animation';
import { AKUN_PERAN } from '@/data/constants';
import { invalidateClientDataCache } from '@/lib/client-data-cache';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/admin/kelola';
  const safeNext = nextPath.startsWith('/admin') ? nextPath : '/admin/kelola';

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
      message?: string;
    };
    if (res.ok && data.ok) {
      invalidateClientDataCache();
      router.push(safeNext);
      router.refresh();
      return null;
    }
    return data.message || 'ID Admin atau PIN salah.';
  };

  return (
    <ProSignInAnimation
      mode="page"
      defaultUsername={AKUN_PERAN.ADMIN.username}
      autoFocusField="pin"
      backHref="/"
      onSubmitCredentials={handleSubmitCredentials}
      formId="login-page-form"
      usernameInputId="login-page-username"
      pinInputId="login-page-pin"
      errorMsgId="login-page-error-msg"
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F7FB] dark:bg-[#070B18]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
