import 'server-only';

const DEV_FALLBACK_SESSION_SECRET = 'simon-spp-dev-secret-jombang-2026-change-in-prod';

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL?.trim() || '';
}

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim() || '';
  if (envSecret.length >= 16) return envSecret;
  if (!isProductionRuntime()) {
    return DEV_FALLBACK_SESSION_SECRET;
  }
  throw new Error('SESSION_SECRET wajib dikonfigurasi (minimal 16 karakter) di production.');
}

export function getAdminCredentials(): {
  username: string;
  password: string;
  passwordHash: string;
} {
  const username = (process.env.ADMIN_USERNAME?.trim() || 'admin').toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim() || '';
  const rawPassword = process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_PIN?.trim() || '';
  const password = rawPassword || (!isProductionRuntime() && !passwordHash ? 'admin123' : '');
  return { username, password, passwordHash };
}

export function getCronSecret(): string {
  return process.env.CRON_SECRET?.trim() || '';
}

export function getBridgeEncryptionKeySource(): string {
  const explicit = process.env.BRIDGE_ENCRYPTION_KEY?.trim() || '';
  if (explicit.length >= 16) return explicit;
  return getSessionSecret();
}

export function getPublicAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : '')
  );
}
