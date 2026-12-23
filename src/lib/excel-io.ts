import type { Buffer as ExcelJsBuffer, CellValue } from 'exceljs';

export interface ParsedWorkbookSheets {
  sheetNames: string[];
  matrices: Record<string, unknown[][]>;
}

function formatUtcDateIso(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeExcelCellValue(val: CellValue | undefined): unknown {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return formatUtcDateIso(val);
  }
  if (typeof val === 'number' || typeof val === 'string') {
    return val;
  }
  if (typeof val === 'boolean') {
    return val ? 'TRUE' : 'FALSE';
  }
  if (typeof val === 'object') {
    if ('error' in val && val.error !== undefined) {
      return String(val.error);
    }
    if ('result' in val) {
      return normalizeExcelCellValue(val.result as CellValue | undefined);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || '').join('');
    }
    if ('text' in val) {
      return normalizeExcelCellValue(val.text as CellValue | undefined);
    }
  }
  return String(val);
}

/**
 * Mem-parsing file `.xlsx` (ArrayBuffer / Uint8Array) menjadi matriks sel per sheet
 * menggunakan `exceljs` (bebas kerentanan Prototype Pollution & ReDoS milik xlsx@0.18.5).
 */
export async function parseXlsxBufferToSheets(
  input: ArrayBuffer | Uint8Array
): Promise<ParsedWorkbookSheets> {
  const ExcelJS = await import('exceljs');
  const WorkbookCtor = ExcelJS.Workbook ?? ExcelJS.default?.Workbook;
  const wb = new WorkbookCtor();

  const arrayBuffer =
    input instanceof Uint8Array
      ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength)
      : input;
  await wb.xlsx.load(arrayBuffer as ExcelJsBuffer);

  const sheetNames: string[] = [];
  const matrices: Record<string, unknown[][]> = {};

  for (const ws of wb.worksheets) {
    const name = ws.name;
    sheetNames.push(name);
    const maxRow = ws.actualRowCount > 0 ? ws.rowCount : 0;
    const maxCol = ws.columnCount;
    const rows: unknown[][] = [];

    if (maxRow > 0 && maxCol > 0) {
      for (let r = 1; r <= maxRow; r++) {
        const rowObj = ws.getRow(r);
        const arr: unknown[] = new Array(maxCol);
        for (let c = 1; c <= maxCol; c++) {
          arr[c - 1] = normalizeExcelCellValue(rowObj.getCell(c).value);
        }
        rows.push(arr);
      }
    }

    matrices[name] = rows;
  }

  return { sheetNames, matrices };
}

export interface SheetExportSpec {
  name: string;
  rows: (string | number)[][];
}

/**
 * Membuat file `.xlsx` dari daftar sheet menggunakan `exceljs` dan mengembalikan ArrayBuffer.
 */
export async function buildWorkbookXlsxBuffer(sheets: SheetExportSpec[]): Promise<ArrayBuffer> {
  const ExcelJS = await import('exceljs');
  const WorkbookCtor = ExcelJS.Workbook ?? ExcelJS.default?.Workbook;
  const wb = new WorkbookCtor();

  for (const spec of sheets) {
    const ws = wb.addWorksheet(spec.name.slice(0, 31));
    for (const row of spec.rows) {
      ws.addRow(row);
    }
  }

  const out = await wb.xlsx.writeBuffer();
  if (out instanceof ArrayBuffer) return out;
  const bytes = new Uint8Array(out as ArrayLike<number>);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/**
 * Mengunduh file `.xlsx` langsung di browser menggunakan Blob + Object URL.
 */
export async function downloadWorkbookXlsx(
  filename: string,
  sheets: SheetExportSpec[]
): Promise<void> {
  const buffer = await buildWorkbookXlsxBuffer(sheets);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
