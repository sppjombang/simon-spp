import { describe, expect, it } from 'vitest';
import {
  parseAppsScriptWebAppUrl,
  parseGoogleSheetsUrl,
} from '@/lib/google-sheets-url';

describe('google-sheets-url anti-SSRF validation', () => {
  it('accepts valid standard and published Google Sheets URLs', () => {
    const std = parseGoogleSheetsUrl(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    );
    expect(std.ok).toBe(true);
    if (std.ok) {
      expect(std.data.exportUrl).toBe(
        'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/export?format=xlsx'
      );
    }

    const pub = parseGoogleSheetsUrl(
      'https://docs.google.com/spreadsheets/d/e/2PACX-1vQwertyuiopAsdfghjklZxcvbnm123456/pubhtml'
    );
    expect(pub.ok).toBe(true);
  });

  it('rejects SSRF vectors (http, private IP, custom port, userinfo, non-Google hosts)', () => {
    expect(parseGoogleSheetsUrl('http://169.254.169.254/latest/meta-data/').ok).toBe(false);
    expect(parseGoogleSheetsUrl('https://docs.google.com:8443/spreadsheets/d/1234567890ab/edit').ok).toBe(false);
    expect(parseGoogleSheetsUrl('https://user:pass@docs.google.com/spreadsheets/d/1234567890ab/edit').ok).toBe(false);
    expect(parseGoogleSheetsUrl('https://evil.com/spreadsheets/d/1234567890ab/edit').ok).toBe(false);
  });

  it('validates Apps Script Web App URLs strictly and rejects /dev', () => {
    const ok = parseAppsScriptWebAppUrl(
      'https://script.google.com/macros/s/AKfycbz1234567890abcdefghij1234567890/exec'
    );
    expect(ok.ok).toBe(true);

    const dev = parseAppsScriptWebAppUrl(
      'https://script.google.com/macros/s/AKfycbz1234567890abcdefghij1234567890/dev'
    );
    expect(dev.ok).toBe(false);

    const evil = parseAppsScriptWebAppUrl('https://127.0.0.1/macros/s/AKfycbz1234567890abcdef/exec');
    expect(evil.ok).toBe(false);
  });
});
