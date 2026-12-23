import 'server-only';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { BerkasRecord } from '@/types/simon';

export interface CompressedSnapshotEnvelope {
  __codec: 'gzip-base64-v1';
  count: number;
  data: string;
}

function isCompressedEnvelope(raw: unknown): raw is CompressedSnapshotEnvelope {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return obj.__codec === 'gzip-base64-v1' && typeof obj.data === 'string';
}

/**
 * Mengompres daftar berkas snapshot dengan gzip (mengosongkan field turunan `tahapan`
 * yang selalu dihitung ulang saat pemulihan) sehingga ukuran turun ~95% (~2,9 MB -> ~140 KB).
 */
export function encodeSnapshotPayload(records: BerkasRecord[]): CompressedSnapshotEnvelope {
  const compact = records.map((b) => (b.tahapan && b.tahapan.length > 0 ? { ...b, tahapan: [] } : b));
  const jsonBuf = Buffer.from(JSON.stringify(compact), 'utf8');
  const gzBuf = gzipSync(jsonBuf, { level: 6 });
  return {
    __codec: 'gzip-base64-v1',
    count: records.length,
    data: gzBuf.toString('base64'),
  };
}

/**
 * Mendekode payload snapshot baik format baru (gzip-base64-v1) maupun format lama (array JSON mentah).
 */
export function decodeSnapshotPayload(raw: unknown): BerkasRecord[] {
  if (Array.isArray(raw)) {
    return raw as BerkasRecord[];
  }
  if (isCompressedEnvelope(raw)) {
    try {
      const gzBuf = Buffer.from(raw.data, 'base64');
      const jsonStr = gunzipSync(gzBuf).toString('utf8');
      const parsed = JSON.parse(jsonStr);
      return Array.isArray(parsed) ? (parsed as BerkasRecord[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Mengecek apakah payload snapshot berisi minimal 1 data berkas tanpa harus mendekompresi penuh.
 */
export function hasSnapshotPayload(raw: unknown): boolean {
  if (Array.isArray(raw)) return raw.length > 0;
  if (isCompressedEnvelope(raw)) {
    return (typeof raw.count === 'number' ? raw.count > 0 : raw.data.length > 0) && raw.data.length > 0;
  }
  return false;
}
