import type { DataUkurParseResult, DataUkurRawRow } from '@/types/simon';

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const textDecoder = new TextDecoder('utf-8');

function decodeXmlEntities(raw: string): string {
  if (!raw || raw.indexOf('&') === -1) return raw;
  return raw.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (match, entity: string) => {
      if (entity === 'amp') return '&';
      if (entity === 'lt') return '<';
      if (entity === 'gt') return '>';
      if (entity === 'quot') return '"';
      if (entity === 'apos') return "'";
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (entity.startsWith('#')) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return match;
    }
  );
}

function parseZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.byteLength;
  const minEocd = Math.max(0, len - 65557);

  let eocdOffset = -1;
  for (let i = len - 22; i >= minEocd; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('File bukan arsip Excel (.xlsx) yang valid.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  const entries = new Map<string, ZipEntry>();
  let pos = cdOffset;
  for (let i = 0; i < totalEntries && pos + 46 <= len; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const fileNameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const nameStart = pos + 46;
    const name = textDecoder
      .decode(bytes.subarray(nameStart, nameStart + fileNameLength))
      .replace(/\\/g, '/');

    entries.set(name, {
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    pos = nameStart + fileNameLength + extraLength + commentLength;
  }

  return entries;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung DecompressionStream untuk membaca file .xlsx besar.');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function readZipEntryText(
  bytes: Uint8Array,
  entries: Map<string, ZipEntry>,
  entryPath: string
): Promise<string | null> {
  const normalized = entryPath.replace(/^\/+/, '');
  const entry =
    entries.get(normalized) ??
    Array.from(entries.values()).find((e) => e.name.toLowerCase() === normalized.toLowerCase());
  if (!entry) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.byteLength || view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error(`Header arsip tidak valid untuk ${entry.name}.`);
  }

  const fnameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + fnameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  const slice = bytes.subarray(dataStart, dataEnd);

  if (entry.compressionMethod === 0) {
    return textDecoder.decode(slice);
  }
  if (entry.compressionMethod === 8) {
    const inflated = await inflateRawBytes(slice);
    return textDecoder.decode(inflated);
  }

  throw new Error(`Metode kompresi ZIP (${entry.compressionMethod}) tidak didukung.`);
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const out: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    let combined = '';
    tRegex.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    out.push(combined);
  }
  return out;
}

function extractXmlAttr(tagAttrs: string, attrName: string): string {
  const regex = new RegExp(`(?:^|\\s)${attrName}=(["'])([^"']*)\\1`, 'i');
  const m = regex.exec(tagAttrs);
  return m ? decodeXmlEntities(m[2]) : '';
}

function resolveDataUkurSheetPath(
  workbookXml: string,
  relsXml: string,
  preferredSheetName = 'DATA UKUR'
): { sheetName: string; path: string } {
  const relMap = new Map<string, string>();
  const relRegex = /<Relationship\b([^>]+?)\/?>/gi;
  let rm: RegExpExecArray | null;
  while ((rm = relRegex.exec(relsXml)) !== null) {
    const id = extractXmlAttr(rm[1], 'Id');
    const target = extractXmlAttr(rm[1], 'Target');
    if (id && target) {
      const cleaned = target.replace(/^\/+/, '');
      relMap.set(id, cleaned.startsWith('xl/') ? cleaned : `xl/${cleaned}`);
    }
  }

  const sheets: { name: string; rId: string }[] = [];
  const sheetRegex = /<sheet\b([^>]+?)\/?>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRegex.exec(workbookXml)) !== null) {
    const name = extractXmlAttr(sm[1], 'name');
    const rId = extractXmlAttr(sm[1], 'r:id') || extractXmlAttr(sm[1], 'id');
    if (name && rId) {
      sheets.push({ name, rId });
    }
  }

  if (sheets.length === 0) {
    throw new Error('Workbook Excel tidak memiliki worksheet.');
  }

  const prefLower = preferredSheetName.trim().toLowerCase();
  const chosen =
    sheets.find((s) => s.name.trim().toLowerCase() === prefLower) ??
    sheets.find((s) => s.name.toLowerCase().includes('data ukur')) ??
    sheets[0];

  const path = relMap.get(chosen.rId);
  if (!path) {
    throw new Error(`Target XML untuk sheet "${chosen.name}" tidak ditemukan.`);
  }

  return { sheetName: chosen.name, path };
}

function colLettersToIndex(letters: string): number {
  let num = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      num = num * 26 + (code - 64);
    } else if (code >= 97 && code <= 122) {
      num = num * 26 + (code - 96);
    }
  }
  return num;
}

function parseCellValue(cellAttrs: string, cellBody: string, sharedStrings: string[]): string {
  const cellType = extractXmlAttr(cellAttrs, 't');
  if (cellType === 'e') return '';

  if (cellType === 'inlineStr') {
    let out = '';
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRegex.exec(cellBody)) !== null) {
      out += decodeXmlEntities(tm[1]);
    }
    return out;
  }

  const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cellBody);
  if (!vMatch) return '';
  const rawV = decodeXmlEntities(vMatch[1]);

  if (cellType === 's') {
    const idx = Number.parseInt(rawV, 10);
    return Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length
      ? sharedStrings[idx]
      : '';
  }

  return rawV;
}

function normHdr(raw: string): string {
  return raw.replace(/\u00A0/g, ' ').trim().toUpperCase().replace(/\s+/g, ' ');
}

function isValidPuHeaderName(raw: string): boolean {
  const clean = normHdr(raw);
  if (!clean) return false;
  if (/^#(N\/A|VALUE!|REF!|NAME\?|DIV\/0!|NULL!|NUM!)$/.test(clean)) return false;
  if (/^\d+$/.test(clean)) return false;
  if (/^(TGL|TANGGAL|NO\s*SPK|PEMBANTU\s*UKUR|PENGGUNAAN|JUMLAH|TOTAL|BIAYA|LUAS|PPH|PU|URUT|BERKAS|NIP|PANGKAT|JENIS|DESA|KECAMATAN|KODE|NAMA)/.test(clean)) {
    return false;
  }
  return /[A-Z]{2,}/.test(clean);
}

interface DetectedColumns {
  tglEntry: number;
  urut: number;
  berkas: number;
  jenisKegiatan: number;
  nama: number;
  desa: number;
  kecamatan: number;
  namaPuLangsung: number;
  noSpk: number;
  tglSpk: number;
  pembantu1: number;
  pembantu2: number;
  puMatrixCols: { col: number; name: string }[];
  neededCols: Set<number>;
}

function detectDataUkurColumns(headerCells: Map<number, string>): DetectedColumns {
  const findCol = (candidates: string[], fallback = -1): number => {
    const targets = candidates.map(normHdr);
    for (const target of targets) {
      for (const [col, rawVal] of headerCells.entries()) {
        if (normHdr(rawVal) === target) return col;
      }
    }
    return fallback;
  };

  const tglEntry = findCol(['TANGGAL'], 1);
  const urut = findCol(['URUT', 'NO URUT', 'NO'], 2);
  const berkas = findCol(['BERKAS', 'NO BERKAS', 'NO. BERKAS'], 3);
  const jenisKegiatan = findCol(['JENIS KEGIATAN', 'JENIS PERMOHONAN', 'PERMOHONAN'], 13);
  const nama = findCol(['NAMA', 'NAMA PEMOHON'], 17);
  const desa = findCol(['DESA / KELURAHAN', 'DESA/KELURAHAN', 'DESA', 'KELURAHAN'], 19);
  const kecamatan = findCol(['KECAMATAN', 'KEC'], 20);
  const namaPuLangsung = findCol(['NAMA PU', 'PETUGAS UKUR'], -1);
  const noSpk = findCol(['NO SPK', 'NO. SPK', 'NOMOR SPK'], 50);
  const tglSpk = findCol(['TGL SPK', 'TANGGAL SPK'], 51);
  const pembantu1 = findCol(['PEMBANTU UKUR 1'], 52);
  const pembantu2 = findCol(['PEMBANTU UKUR 2'], 53);

  const tgl307Col = findCol(['TGL 307'], 30);
  const puStart = Math.max(tgl307Col + 1, 21);
  const puEnd = noSpk > puStart ? noSpk - 1 : 49;

  const puMatrixCols: { col: number; name: string }[] = [];
  for (let col = puStart; col <= puEnd; col++) {
    const rawHeader = (headerCells.get(col) || '').replace(/\u00A0/g, ' ').trim();
    if (isValidPuHeaderName(rawHeader)) {
      puMatrixCols.push({ col, name: rawHeader });
    }
  }

  const neededCols = new Set<number>([
    tglEntry,
    urut,
    berkas,
    jenisKegiatan,
    nama,
    desa,
    kecamatan,
    noSpk,
    tglSpk,
    pembantu1,
    pembantu2,
  ]);
  if (namaPuLangsung > 0) neededCols.add(namaPuLangsung);
  for (const item of puMatrixCols) neededCols.add(item.col);
  neededCols.delete(-1);

  return {
    tglEntry,
    urut,
    berkas,
    jenisKegiatan,
    nama,
    desa,
    kecamatan,
    namaPuLangsung,
    noSpk,
    tglSpk,
    pembantu1,
    pembantu2,
    puMatrixCols,
    neededCols,
  };
}

function parseRowCells(
  rowBody: string,
  sharedStrings: string[],
  filterCols?: Set<number>
): Map<number, string> {
  const cells = new Map<number, string>();
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let cm: RegExpExecArray | null;
  while ((cm = cellRegex.exec(rowBody)) !== null) {
    const attrs = cm[1];
    const body = cm[2] || '';
    if (!body) continue;
    const refMatch = /\br=["']([A-Za-z]+)\d+["']/.exec(attrs);
    if (!refMatch) continue;
    const colIdx = colLettersToIndex(refMatch[1]);
    if (filterCols && !filterCols.has(colIdx)) continue;
    const val = parseCellValue(attrs, body, sharedStrings);
    if (val !== '') {
      cells.set(colIdx, val);
    }
  }
  return cells;
}

function isPositivePuMark(raw: string | undefined): boolean {
  if (!raw) return false;
  const clean = raw.replace(/\u00A0/g, ' ').trim();
  if (!clean) return false;
  if (clean === '1') return true;
  const num = Number(clean);
  return Number.isFinite(num) && num === 1;
}

/**
 * Membaca sheet `DATA UKUR` secara selektif dari file Excel `PENGOLAHAN DATA UKUR 2026.xlsx`
 * tanpa mengekstrak 25 sheet lainnya agar selesai dalam ~1-2 detik di browser maupun Node.js.
 */
export async function parseDataUkurXlsxBuffer(
  input: ArrayBuffer | Uint8Array,
  options?: { sheetName?: string }
): Promise<DataUkurParseResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const bytes =
    input instanceof Uint8Array
      ? input
      : new Uint8Array(input);

  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('Format file harus berupa Excel .xlsx yang valid.');
  }

  const entries = parseZipEntries(bytes);
  const [workbookXml, relsXml, sharedStringsXml] = await Promise.all([
    readZipEntryText(bytes, entries, 'xl/workbook.xml'),
    readZipEntryText(bytes, entries, 'xl/_rels/workbook.xml.rels'),
    readZipEntryText(bytes, entries, 'xl/sharedStrings.xml'),
  ]);

  if (!workbookXml || !relsXml) {
    throw new Error('Struktur workbook Excel (.xlsx) tidak lengkap.');
  }

  const target = resolveDataUkurSheetPath(
    workbookXml,
    relsXml,
    options?.sheetName || 'DATA UKUR'
  );
  const sheetXml = await readZipEntryText(bytes, entries, target.path);
  if (!sheetXml) {
    throw new Error(`Sheet "${target.sheetName}" tidak ditemukan di dalam file Excel.`);
  }

  const sharedStrings = parseSharedStrings(sharedStringsXml);

  let cols: DetectedColumns | null = null;
  let totalRowsScanned = 0;
  let totalRows2026 = 0;
  const rows: DataUkurRawRow[] = [];

  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRegex.exec(sheetXml)) !== null) {
    totalRowsScanned++;
    const rMatch = /\br=["'](\d+)["']/.exec(rm[1]);
    const rowNumber = rMatch ? Number.parseInt(rMatch[1], 10) : totalRowsScanned;
    const rowBody = rm[2];

    if (rowNumber === 1) {
      const hdrMap = parseRowCells(rowBody, sharedStrings);
      cols = detectDataUkurColumns(hdrMap);
      continue;
    }

    if (!cols) continue;

    // Baris 2 di DATA UKUR adalah baris nomor indeks kolom ("TGL/BLN/TAHUN", "0", "1", "3"...)
    if (rowNumber === 2) {
      const r2 = parseRowCells(rowBody, sharedStrings, cols.neededCols);
      const b2 = (r2.get(cols.berkas) || '').trim();
      const t2 = (r2.get(cols.tglEntry) || '').trim().toUpperCase();
      if (t2.includes('TGL/BLN') || b2 === '1' || b2 === '0') {
        continue;
      }
    }

    // Lewati cepat baris kosong (hampir 46.000 baris di file 13 MB tidak punya isi di kolom BERKAS/NAMA)
    const cells = parseRowCells(rowBody, sharedStrings, cols.neededCols);
    const berkasRaw = (cells.get(cols.berkas) || '').replace(/\u00A0/g, ' ').trim();
    const namaRaw = (cells.get(cols.nama) || '').replace(/\u00A0/g, ' ').trim();
    if (!berkasRaw && !namaRaw) continue;
    if (!berkasRaw) continue;

    const puTerdeteksi: string[] = [];
    if (cols.namaPuLangsung > 0) {
      const directPu = (cells.get(cols.namaPuLangsung) || '').replace(/\u00A0/g, ' ').trim();
      if (directPu) puTerdeteksi.push(directPu);
    }
    for (const puCol of cols.puMatrixCols) {
      if (isPositivePuMark(cells.get(puCol.col))) {
        puTerdeteksi.push(puCol.name);
      }
    }

    const tglEntryRaw = (cells.get(cols.tglEntry) || '').replace(/\u00A0/g, ' ').trim();
    const tglSpkRaw = (cells.get(cols.tglSpk) || '').replace(/\u00A0/g, ' ').trim();
    const noSpkRaw = (cells.get(cols.noSpk) || '')
      .replace(/\u00A0/g, ' ')
      .replace(/^[:\s]+/, '')
      .trim();

    if (
      berkasRaw.includes('2026') ||
      tglSpkRaw.includes('2026') ||
      tglEntryRaw.includes('2026')
    ) {
      totalRows2026++;
    }

    const pembantuUkur = [
      (cells.get(cols.pembantu1) || '').replace(/\u00A0/g, ' ').trim(),
      (cells.get(cols.pembantu2) || '').replace(/\u00A0/g, ' ').trim(),
    ].filter(Boolean);

    rows.push({
      rowExcel: rowNumber,
      berkasRaw,
      urutRaw: (cells.get(cols.urut) || '').trim(),
      noSpk: noSpkRaw,
      tglEntryRaw,
      tglSpkRaw,
      namaRaw,
      desaRaw: (cells.get(cols.desa) || '').replace(/\u00A0/g, ' ').trim(),
      kecamatanRaw: (cells.get(cols.kecamatan) || '').replace(/\u00A0/g, ' ').trim(),
      jenisKegiatanRaw: (cells.get(cols.jenisKegiatan) || '').replace(/\u00A0/g, ' ').trim(),
      puTerdeteksi,
      pembantuUkur,
    });
  }

  if (!cols) {
    throw new Error(`Header kolom tidak ditemukan pada sheet "${target.sheetName}".`);
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    sheetName: target.sheetName,
    totalRowsScanned,
    totalValidRows: rows.length,
    totalRows2026,
    puColumnsDetected: cols.puMatrixCols.map((c) => c.name),
    rows,
    parseTimeMs: Math.max(1, Math.round(t1 - t0)),
  };
}
