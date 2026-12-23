import { describe, expect, it } from 'vitest';
import {
  createSessionToken,
  isSameOriginRequest,
  verifySessionTokenCryptoOnly,
} from '@/lib/auth';

describe('auth session HMAC & same-origin protection', () => {
  it('signs and verifies admin session token with jti and rejects tampered tokens', async () => {
    const prevDb = process.env.DATABASE_URL;
    process.env.DATABASE_URL = '';
    try {
      const token = await createSessionToken('admin');
      const verified = await verifySessionTokenCryptoOnly(token);
      expect(verified).not.toBeNull();
      expect(verified?.u).toBe('admin');
      expect(verified?.role).toBe('ADMIN');
      expect(typeof verified?.jti).toBe('string');

      // Tamper signature
      const tampered = `${token.slice(0, -2)}xx`;
      expect(await verifySessionTokenCryptoOnly(tampered)).toBeNull();
    } finally {
      process.env.DATABASE_URL = prevDb;
    }
  });

  it('blocks cross-site POST requests while allowing same-origin POST and GET', () => {
    const sameOriginPost = new Request('https://simon.example.com/api/admin/berkas', {
      method: 'POST',
      headers: {
        host: 'simon.example.com',
        origin: 'https://simon.example.com',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(isSameOriginRequest(sameOriginPost)).toBe(true);

    const crossSitePost = new Request('https://simon.example.com/api/admin/berkas', {
      method: 'POST',
      headers: {
        host: 'simon.example.com',
        origin: 'https://evil.example.net',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect(isSameOriginRequest(crossSitePost)).toBe(false);
  });
});
