'use client';

const DB_NAME = 'simon-spp-spk-handles';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'data-ukur-xlsx';

interface FileSystemFileHandleLike {
  name: string;
  getFile: () => Promise<File>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
}

interface WindowWithFilePicker extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandleLike[]>;
}

export interface SavedDataUkurHandleMeta {
  name: string;
  savedAtISO: string;
}

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    typeof (window as WindowWithFilePicker).showOpenFilePicker === 'function' &&
    typeof indexedDB !== 'undefined'
  );
}

function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readStoredRecord(): Promise<{
  handle: FileSystemFileHandleLike;
  savedAtISO: string;
} | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(HANDLE_KEY);
      req.onsuccess = () => {
        const val = req.result as
          | { handle?: FileSystemFileHandleLike; savedAtISO?: string }
          | undefined;
        db.close();
        if (val?.handle && typeof val.handle.getFile === 'function') {
          resolve({
            handle: val.handle,
            savedAtISO: val.savedAtISO || new Date().toISOString(),
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeStoredHandle(handle: FileSystemFileHandleLike): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(
        { handle, savedAtISO: new Date().toISOString() },
        HANDLE_KEY
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getSavedDataUkurHandleMeta(): Promise<SavedDataUkurHandleMeta | null> {
  if (!isFileSystemAccessSupported()) return null;
  const rec = await readStoredRecord();
  if (!rec) return null;
  return {
    name: rec.handle.name,
    savedAtISO: rec.savedAtISO,
  };
}

export async function clearSavedDataUkurHandle(): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Membuka dialog pilih file LAN (Chrome/Edge), menyimpan handle referensi (bukan salinan file)
 * di IndexedDB, dan mengembalikan objek File versi terbaru saat ini.
 */
export async function pickAndSaveDataUkurFile(): Promise<{
  file: File;
  name: string;
} | null> {
  if (!isFileSystemAccessSupported()) return null;
  const picker = (window as WindowWithFilePicker).showOpenFilePicker;
  if (!picker) return null;

  try {
    const handles = await picker({
      multiple: false,
      types: [
        {
          description: 'Excel Data Ukur (.xlsx)',
          accept: {
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
          },
        },
      ],
    });
    const handle = handles?.[0];
    if (!handle) return null;
    await writeStoredHandle(handle);
    const file = await handle.getFile();
    return { file, name: handle.name || file.name };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

/**
 * Membaca ulang versi LIVE terbaru dari handle file LAN yang sebelumnya ditautkan.
 */
export async function reloadSavedDataUkurFile(): Promise<{
  file: File;
  name: string;
} | null> {
  if (!isFileSystemAccessSupported()) return null;
  const rec = await readStoredRecord();
  if (!rec) return null;

  const { handle } = rec;
  if (typeof handle.queryPermission === 'function') {
    const current = await handle.queryPermission({ mode: 'read' });
    if (current !== 'granted' && typeof handle.requestPermission === 'function') {
      const requested = await handle.requestPermission({ mode: 'read' });
      if (requested !== 'granted') {
        throw new Error(
          'Izin baca file ditolak browser. Klik "Muat Ulang" lalu pilih Izinkan / Allow.'
        );
      }
    }
  }

  const file = await handle.getFile();
  return { file, name: handle.name || file.name };
}
