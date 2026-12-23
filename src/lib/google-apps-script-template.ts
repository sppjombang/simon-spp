const CONFIGURED_APP_URL = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');

export const DEFAULT_SIMON_WEBHOOK_URLS = [
  CONFIGURED_APP_URL
    ? `${CONFIGURED_APP_URL}/api/webhooks/sheets`
    : 'https://simonspp-kantahjombang.vercel.app/api/webhooks/sheets',
] as const;

/**
 * Menghasilkan skrip Google Apps Script (`Code.gs`) untuk koneksi 2 arah Google Sheets <-> SIMON SPP.
 */
export function generateAppsScriptBridgeCode(options: {
  token: string;
  defaultSheetName?: string;
  webhookUrl?: string;
  webhookUrls?: string[];
}): string {
  const tokenJson = JSON.stringify(
    String(options.token || 'GANTI_TOKEN_RAHASIA_MIN_16_KARAKTER').trim()
  );
  const sheetNameJson = JSON.stringify(
    String(options.defaultSheetName || 'OPNAME').trim() || 'OPNAME'
  );
  const baseUrls =
    Array.isArray(options.webhookUrls) && options.webhookUrls.length > 0
      ? options.webhookUrls
      : [...DEFAULT_SIMON_WEBHOOK_URLS];
  const combinedUrls = [...baseUrls];
  const singleExtra = String(options.webhookUrl || '').trim();
  if (singleExtra) combinedUrls.push(singleExtra);

  const uniqueWebhookUrls: string[] = [];
  for (const raw of combinedUrls) {
    const trimmed = String(raw || '').trim();
    if (trimmed && !uniqueWebhookUrls.includes(trimmed)) {
      uniqueWebhookUrls.push(trimmed);
    }
  }
  const webhookUrlsJson = JSON.stringify(uniqueWebhookUrls, null, 2)
    .split('\n')
    .map((line, idx) => (idx === 0 ? line : `  ${line}`))
    .join('\n');

  return `// =========================================================================
// SIMON SPP <-> Google Spreadsheets Bridge (Koneksi 2 Arah)
// Cara pasang di Google Sheets:
// 1. Buka Ekstensi -> Apps Script, hapus kode contoh, lalu tempel skrip ini.
// 2. Klik Simpan, lalu klik Deploy -> New deployment -> pilih Type: Web app.
// 3. Execute as: "Me" | Who has access: "Anyone" -> klik Deploy.
// 4. Salin URL Web app (/exec) beserta token ke halaman Impor SIMON SPP.
// Opsional (Realtime Sheets -> SIMON SPP):
// Buka menu Triggers (ikon jam) -> Add Trigger -> pilih fungsi "onSimonSheetEdit"
// -> Event source: "From spreadsheet" -> Event type: "On edit".
// =========================================================================

var CONFIG = {
  BRIDGE_TOKEN: ${tokenJson},
  DEFAULT_SHEET_NAME: ${sheetNameJson},
  // Daftar URL webhook tujuan (Sheets -> SIMON SPP).
  // Catatan: URL localhost otomatis dilewati oleh server cloud Google; ganti dengan URL tunnel HTTPS (cloudflared/ngrok) jika ingin tes webhook masuk ke lokal.
  SIMON_WEBHOOK_URLS: ${webhookUrlsJson},
};

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    if (!body || body.token !== CONFIG.BRIDGE_TOKEN) {
      return jsonResponse_({ ok: false, message: 'Token bridge tidak cocok.' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = String(body.action || 'ping');

    if (action === 'ping') {
      return jsonResponse_(handlePing_(ss, body));
    }
    if (action === 'pull') {
      return jsonResponse_(handlePull_(ss, body));
    }
    if (action === 'update_berkas') {
      return jsonResponse_(withScriptLock_(function () {
        return handleUpdateBerkas_(ss, body);
      }));
    }
    if (action === 'upsert_berkas') {
      return jsonResponse_(withScriptLock_(function () {
        return handleUpsertBerkas_(ss, body);
      }));
    }
    if (action === 'delete_berkas') {
      return jsonResponse_(withScriptLock_(function () {
        return handleDeleteBerkas_(ss, body);
      }));
    }

    return jsonResponse_({ ok: false, message: 'Aksi tidak dikenali: ' + action });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      message: err && err.message ? String(err.message) : String(err),
    });
  }
}

function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Spreadsheet sedang sibuk memproses permintaan lain. Coba lagi sebentar.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normHeader_(val) {
  return String(val == null ? '' : val).trim().toUpperCase().replace(/\\s+/g, ' ');
}

function normKey_(val) {
  return String(val == null ? '' : val).trim().toUpperCase().replace(/\\s+/g, '');
}

function resolveTargetSheet_(ss, requestedName) {
  var sheets = ss.getSheets();
  if (!sheets || sheets.length === 0) {
    throw new Error('Spreadsheet tidak memiliki sheet.');
  }

  var pref = String(requestedName || CONFIG.DEFAULT_SHEET_NAME || '').trim().toLowerCase();
  var i;
  if (pref) {
    for (i = 0; i < sheets.length; i++) {
      if (sheets[i].getName().trim().toLowerCase() === pref) {
        return sheets[i];
      }
    }
  }

  for (i = 0; i < sheets.length; i++) {
    if (sheets[i].getName().trim().toUpperCase() === 'OPNAME') {
      return sheets[i];
    }
  }

  for (i = 0; i < sheets.length; i++) {
    var topRows = sheets[i].getRange(1, 1, Math.min(2, Math.max(1, sheets[i].getLastRow())), Math.max(1, sheets[i].getLastColumn())).getValues();
    var hdr = (topRows[0] || []).map(normHeader_);
    if ((hdr.indexOf('BERKAS') !== -1 || hdr.indexOf('NO BERKAS') !== -1 || hdr.indexOf('NO. BERKAS') !== -1 || hdr.indexOf('NO BERKAS UKUR') !== -1) && hdr.indexOf('POSISI') !== -1) {
      return sheets[i];
    }
  }

  return sheets[0];
}

function detectOpnameLayout_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    return null;
  }

  var topCount = Math.min(5, lastRow);
  var topValues = sheet.getRange(1, 1, topCount, lastCol).getValues();
  var headerIdx = 0;
  var i;
  for (i = 0; i < topValues.length; i++) {
    var calon = topValues[i].map(normHeader_);
    if (
      (calon.indexOf('NO BERKAS') !== -1 && calon.indexOf('TAHUN') !== -1) ||
      (calon.indexOf('NO BERKAS UKUR') !== -1 && (calon.indexOf('TAHUN') !== -1 || calon.indexOf('POSISI') !== -1)) ||
      (calon.indexOf('BERKAS') !== -1 && calon.indexOf('POSISI') !== -1) ||
      ((calon.indexOf('NO. BERKAS') !== -1 || calon.indexOf('NO BERKAS') !== -1) && calon.indexOf('POSISI') !== -1)
    ) {
      headerIdx = i;
      break;
    }
  }

  var headerNorm = (topValues[headerIdx] || []).map(normHeader_);
  var subHeaderNorm = topValues[headerIdx + 1] ? topValues[headerIdx + 1].map(normHeader_) : [];
  var idxBerkasUtama = headerNorm.indexOf('BERKAS');
  var idxNamaUtama = headerNorm.indexOf('NAMA PEMOHON') !== -1
    ? headerNorm.indexOf('NAMA PEMOHON')
    : headerNorm.indexOf('NAMA');

  var adalahSubHeader =
    Boolean(topValues[headerIdx + 1]) &&
    (subHeaderNorm.indexOf('UKUR') !== -1 ||
      subHeaderNorm.indexOf('NON UKUR') !== -1 ||
      subHeaderNorm.indexOf('NONUKUR') !== -1 ||
      subHeaderNorm.indexOf('NO BERKAS UKUR') !== -1) &&
    (idxBerkasUtama === -1 || !subHeaderNorm[idxBerkasUtama]) &&
    (idxNamaUtama === -1 || !subHeaderNorm[idxNamaUtama]);

  function cariKolom(kandidatList, hindariSubUkur) {
    var k, idx, target;
    for (k = 0; k < kandidatList.length; k++) {
      target = normHeader_(kandidatList[k]);
      for (idx = 0; idx < headerNorm.length; idx++) {
        if (headerNorm[idx] !== target) continue;
        if (
          hindariSubUkur &&
          adalahSubHeader &&
          (subHeaderNorm[idx] === 'UKUR' ||
            subHeaderNorm[idx] === 'NON UKUR' ||
            subHeaderNorm[idx] === 'NONUKUR')
        ) {
          continue;
        }
        return idx + 1; // 1-based column
      }
    }
    return -1;
  }

  function cariSubKolom(kandidatList) {
    if (!adalahSubHeader) return -1;
    var k, idx;
    for (k = 0; k < kandidatList.length; k++) {
      idx = subHeaderNorm.indexOf(normHeader_(kandidatList[k]));
      if (idx !== -1) return idx + 1; // 1-based column
    }
    return -1;
  }

  var noBerkasUkurLangsung = cariKolom([
    'NO BERKAS UKUR',
    'NO. BERKAS UKUR',
    'NO BERKAS UKUR DAN NON UKUR',
    'NO BERKAS UKUR / NON UKUR',
    'UKUR',
  ], false);
  var nonUkurLangsung = cariKolom([
    'NON UKUR',
    'NONUKUR',
    'NO BERKAS NON UKUR',
    'NO. BERKAS NON UKUR',
    'NO BERKAS NONUKUR',
    'NO. BERKAS NONUKUR',
  ], false);

  var colMap = {
    berkas: cariKolom(['BERKAS'], false),
    noBerkasUkur: noBerkasUkurLangsung !== -1 ? noBerkasUkurLangsung : cariSubKolom(['UKUR', 'NO BERKAS UKUR', 'NO. BERKAS UKUR']),
    nonUkur: nonUkurLangsung !== -1 ? nonUkurLangsung : cariSubKolom(['NON UKUR', 'NONUKUR', 'NO BERKAS NON UKUR', 'NO. BERKAS NON UKUR']),
    noBerkas: cariKolom(['NO BERKAS', 'NO. BERKAS'], true),
    tahun: cariKolom(['TAHUN'], false),
    nama: cariKolom(['NAMA', 'NAMA PEMOHON', 'NAMA PEMOHON/KUASA'], false),
    desa: cariKolom(['DESA', 'KELURAHAN'], false),
    kecamatan: cariKolom(['KECAMATAN', 'KEC'], false),
    permohonan: cariKolom(['PERMOHONAN', 'JENIS PERMOHONAN'], false),
    namaPU: cariKolom(['Nama PU', 'NAMA PU'], false),
    tglSPK: cariKolom(['Tanggal SPK', 'TGL SPK'], false),
    tglSetorPU: cariKolom(['TGL Setor PU', 'Tanggal Setor PU', 'TGL Setor PU/PG', 'Tanggal Setor PU/PG', 'TGL SETOR PU / PG'], false),
    namaPG: cariKolom(['Nama PG dan Entry SU', 'Nama PG', 'NAMA PG & ENTRY SU'], false),
    korsubTematik: cariKolom(['Korsub Tematik'], false),
    korsubSurvei: cariKolom(['Korsub Survei'], false),
    kasi: cariKolom(['Kasi'], false),
    posisi: cariKolom(['Posisi', 'POSISI'], false),
    tanggalPosisi: cariKolom(['TANGGAL POSISI', 'TGL POSISI'], false),
    keterangan: cariKolom(['KENDALA/ KETERANGAN', 'KENDALA / KETERANGAN', 'KETERANGAN', 'KENDALA'], false),
  };

  var dataStartRow1 = (adalahSubHeader ? headerIdx + 2 : headerIdx + 1) + 1;
  return {
    lastRow: lastRow,
    lastCol: lastCol,
    dataStartRow1: dataStartRow1,
    colMap: colMap,
  };
}

function getRowCell_(rowArr, col1) {
  if (col1 < 1) return '';
  var v = rowArr[col1 - 1];
  return v == null ? '' : v;
}

function cellToKeyText_(rawVal, tz) {
  if (rawVal == null || rawVal === '') return '';
  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    return Utilities.formatDate(rawVal, tz || 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(rawVal);
}

function stripYearSuffixIfSeparate_(val, tahun) {
  var s = String(val == null ? '' : val).trim();
  var thn = String(tahun == null ? '' : tahun).trim();
  if (!s || !thn) return s;
  var slashIdx = s.lastIndexOf('/');
  if (slashIdx > 0 && normKey_(s.slice(slashIdx + 1)) === normKey_(thn)) {
    return s.slice(0, slashIdx).trim();
  }
  return s;
}

function pushQualifiedKey_(keys, rawVal, thnVal) {
  var val = normKey_(rawVal);
  if (!val) return;
  if (val.indexOf('/') !== -1) {
    keys.push(val);
  } else if (thnVal) {
    keys.push(val + '/' + thnVal);
  } else {
    keys.push(val);
  }
}

function dedupKeys_(arr) {
  return arr.filter(function (v, idx, self) {
    return Boolean(v) && self.indexOf(v) === idx;
  });
}

function extractRowKeys_(rowArr, colMap, tz) {
  var strictKeys = [];
  var bareKeys = [];
  var bVal = normKey_(cellToKeyText_(getRowCell_(rowArr, colMap.berkas), tz));
  var noVal = normKey_(getRowCell_(rowArr, colMap.noBerkas));
  var thnVal = normKey_(getRowCell_(rowArr, colMap.tahun));
  var ukurVal = normKey_(getRowCell_(rowArr, colMap.noBerkasUkur));
  var nonUkurVal = normKey_(getRowCell_(rowArr, colMap.nonUkur));

  if (bVal) {
    strictKeys.push(bVal);
    if (bVal.indexOf('/') === -1 && thnVal) {
      strictKeys.push(bVal + '/' + thnVal);
    }
    bareKeys.push(stripYearSuffixIfSeparate_(bVal, thnVal));
  }
  pushQualifiedKey_(strictKeys, noVal, thnVal);
  pushQualifiedKey_(strictKeys, ukurVal, thnVal);
  pushQualifiedKey_(strictKeys, nonUkurVal, thnVal);

  if (noVal) bareKeys.push(stripYearSuffixIfSeparate_(noVal, thnVal));
  if (ukurVal) bareKeys.push(stripYearSuffixIfSeparate_(ukurVal, thnVal));
  if (nonUkurVal) bareKeys.push(stripYearSuffixIfSeparate_(nonUkurVal, thnVal));

  return {
    strictKeys: dedupKeys_(strictKeys),
    bareKeys: dedupKeys_(bareKeys),
    tahun: thnVal,
  };
}

function buildRecordKeys_(rec, prevOpts) {
  var opts = typeof prevOpts === 'string' ? { prevBerkas: prevOpts } : (prevOpts || {});
  var prevKeys = [];
  var currKeys = [];
  var bareKeys = [];

  var prevThn = normKey_(opts.prevTahun || rec.tahun || '');
  if (opts.prevBerkas) pushQualifiedKey_(prevKeys, opts.prevBerkas, prevThn);
  if (opts.prevNoBerkas) pushQualifiedKey_(prevKeys, opts.prevNoBerkas, prevThn);
  if (opts.prevNoBerkasUkur) pushQualifiedKey_(prevKeys, opts.prevNoBerkasUkur, prevThn);
  if (opts.prevNonUkur) pushQualifiedKey_(prevKeys, opts.prevNonUkur, prevThn);

  var currThn = normKey_(rec.tahun || '');
  if (rec.berkas) pushQualifiedKey_(currKeys, rec.berkas, currThn);
  if (rec.noBerkas) pushQualifiedKey_(currKeys, rec.noBerkas, currThn);
  if (rec.noBerkasUkur) pushQualifiedKey_(currKeys, rec.noBerkasUkur, currThn);
  if (rec.nonUkur) pushQualifiedKey_(currKeys, rec.nonUkur, currThn);

  if (opts.prevNoBerkas) bareKeys.push(normKey_(stripYearSuffixIfSeparate_(opts.prevNoBerkas, prevThn)));
  if (opts.prevNoBerkasUkur) bareKeys.push(normKey_(stripYearSuffixIfSeparate_(opts.prevNoBerkasUkur, prevThn)));
  if (opts.prevNonUkur) bareKeys.push(normKey_(stripYearSuffixIfSeparate_(opts.prevNonUkur, prevThn)));
  if (rec.noBerkas) bareKeys.push(normKey_(stripYearSuffixIfSeparate_(rec.noBerkas, currThn)));
  if (rec.noBerkasUkur) bareKeys.push(normKey_(stripYearSuffixIfSeparate_(rec.noBerkasUkur, currThn)));
  if (rec.nonUkur) bareKeys.push(normKey_(stripYearSuffixIfSeparate_(rec.nonUkur, currThn)));

  var dedupPrev = dedupKeys_(prevKeys);
  var dedupCurr = dedupKeys_(currKeys);
  return {
    prevKeys: dedupPrev,
    currKeys: dedupCurr,
    allKeys: dedupKeys_(dedupPrev.concat(dedupCurr)),
    bareKeys: dedupKeys_(bareKeys),
    prevNama: normHeader_(opts.prevNama || ''),
    prevTahun: prevThn,
    currTahun: currThn,
  };
}

function hasKeyOverlap_(rowKeys, targetKeys) {
  var i, j;
  for (i = 0; i < targetKeys.length; i++) {
    for (j = 0; j < rowKeys.length; j++) {
      if (targetKeys[i] === rowKeys[j]) return true;
    }
  }
  return false;
}

function findMatchingRowFast_(sheet, layout, rec, prevOpts, tz) {
  var keysObj = buildRecordKeys_(rec, prevOpts);
  var colMap = layout.colMap;
  if (layout.lastRow < layout.dataStartRow1) return -1;
  if (keysObj.allKeys.length === 0 && !keysObj.prevNama) return -1;

  if (typeof rec.rowExcel === 'number' && rec.rowExcel >= layout.dataStartRow1 && rec.rowExcel <= layout.lastRow) {
    var singleRow = sheet.getRange(rec.rowExcel, 1, 1, layout.lastCol).getValues()[0];
    var rowInfo = extractRowKeys_(singleRow, colMap, tz);
    var fastTargets = keysObj.prevKeys.length > 0 ? keysObj.prevKeys : keysObj.currKeys;
    if (hasKeyOverlap_(rowInfo.strictKeys, fastTargets)) {
      return rec.rowExcel;
    }
    if (keysObj.prevKeys.length > 0 && keysObj.currKeys.length > 0 && hasKeyOverlap_(rowInfo.strictKeys, keysObj.currKeys)) {
      // Tetap lanjut cek jika prevKeys ada di baris lain, kecuali memang hanya currKeys yang cocok
    } else if (rowInfo.tahun === '' && hasKeyOverlap_(rowInfo.bareKeys, keysObj.bareKeys)) {
      return rec.rowExcel;
    } else if (
      rowInfo.strictKeys.length === 0 &&
      keysObj.prevNama &&
      colMap.nama > 0 &&
      normHeader_(getRowCell_(singleRow, colMap.nama)) === keysObj.prevNama &&
      (!rowInfo.tahun || !keysObj.prevTahun || rowInfo.tahun === keysObj.prevTahun)
    ) {
      return rec.rowExcel;
    }
  }

  var keyCols = [colMap.berkas, colMap.noBerkas, colMap.tahun, colMap.noBerkasUkur, colMap.nonUkur].filter(function (c) {
    return c > 0;
  });
  if (keyCols.length === 0) return -1;

  var minCol = Math.min.apply(null, keyCols);
  var maxCol = Math.max.apply(null, keyCols);
  var numRows = layout.lastRow - layout.dataStartRow1 + 1;
  var sliceVals = sheet.getRange(layout.dataStartRow1, minCol, numRows, maxCol - minCol + 1).getValues();
  var offsetColMap = {
    berkas: colMap.berkas > 0 ? colMap.berkas - minCol + 1 : -1,
    noBerkas: colMap.noBerkas > 0 ? colMap.noBerkas - minCol + 1 : -1,
    tahun: colMap.tahun > 0 ? colMap.tahun - minCol + 1 : -1,
    noBerkasUkur: colMap.noBerkasUkur > 0 ? colMap.noBerkasUkur - minCol + 1 : -1,
    nonUkur: colMap.nonUkur > 0 ? colMap.nonUkur - minCol + 1 : -1,
  };

  var extractedRows = new Array(sliceVals.length);
  var i;
  for (i = 0; i < sliceVals.length; i++) {
    extractedRows[i] = extractRowKeys_(sliceVals[i], offsetColMap, tz);
  }

  if (keysObj.prevKeys.length > 0) {
    for (i = extractedRows.length - 1; i >= 0; i--) {
      if (hasKeyOverlap_(extractedRows[i].strictKeys, keysObj.prevKeys)) {
        return layout.dataStartRow1 + i;
      }
    }
  }

  if (keysObj.currKeys.length > 0) {
    for (i = extractedRows.length - 1; i >= 0; i--) {
      if (hasKeyOverlap_(extractedRows[i].strictKeys, keysObj.currKeys)) {
        return layout.dataStartRow1 + i;
      }
    }
  }

  if (keysObj.bareKeys.length > 0) {
    for (i = extractedRows.length - 1; i >= 0; i--) {
      if (extractedRows[i].tahun === '' && hasKeyOverlap_(extractedRows[i].bareKeys, keysObj.bareKeys)) {
        return layout.dataStartRow1 + i;
      }
    }
  }
  return -1;
}

var OPNAME_DATE_FORMAT = 'dd/mm/yyyy';

function parseIsoToCellValue_(isoVal, tz) {
  var s = String(isoVal == null ? '' : isoVal).trim();
  if (!s) return '';
  var m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(s);
  if (m) {
    try {
      return Utilities.parseDate(s, tz || 'Asia/Jakarta', 'yyyy-MM-dd');
    } catch (e) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
  }
  return s;
}

function copyRowFormatFromSheet_(sheet, layout, targetStartRow1, numRows) {
  if (numRows < 1 || layout.lastRow < layout.dataStartRow1 || layout.lastCol < 1) return;
  var srcRow1 = layout.lastRow;
  sheet
    .getRange(srcRow1, 1, 1, layout.lastCol)
    .copyTo(
      sheet.getRange(targetStartRow1, 1, numRows, layout.lastCol),
      SpreadsheetApp.CopyPasteType.PASTE_FORMAT,
      false
    );
}

function formatMatrixCell_(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  return val == null ? '' : val;
}

function buildFieldPairs_(rec, colMap, fieldsOnly) {
  var allowAll = !fieldsOnly || fieldsOnly.length === 0;
  function allowed(name) {
    return allowAll || fieldsOnly.indexOf(name) !== -1;
  }

  var hasSeparateUkurAndTahun = colMap.noBerkas === -1 && colMap.noBerkasUkur > 0 && colMap.tahun > 0;
  var pairs = [];
  if (colMap.berkas > 0 && (allowed('berkas') || allowed('noBerkas') || allowed('tahun'))) {
    pairs.push({
      col: colMap.berkas,
      val: rec.berkas || '',
      isDate: false,
      onlyIfNonEmptyOnUpdate: hasSeparateUkurAndTahun,
    });
  }
  if (colMap.noBerkas > 0 && colMap.tahun > 0) {
    if (allowed('noBerkas')) pairs.push({ col: colMap.noBerkas, val: rec.noBerkas || '', isDate: false });
    if (allowed('tahun')) pairs.push({ col: colMap.tahun, val: rec.tahun || '', isDate: false });
  } else if (colMap.noBerkas > 0 && (allowed('noBerkas') || allowed('tahun') || allowed('berkas'))) {
    pairs.push({ col: colMap.noBerkas, val: rec.berkas || '', isDate: false });
  } else if (colMap.tahun > 0 && allowed('tahun')) {
    pairs.push({ col: colMap.tahun, val: rec.tahun || '', isDate: false });
  }
  if ((allowed('noBerkasUkur') || (colMap.noBerkas === -1 && allowed('noBerkas'))) && colMap.noBerkasUkur > 0) {
    var valUkur = rec.noBerkasUkur || ((colMap.noBerkas === -1 && !rec.nonUkur) ? (rec.berkas || rec.noBerkas || '') : '');
    if (colMap.tahun > 0 && colMap.noBerkas === -1) {
      valUkur = stripYearSuffixIfSeparate_(valUkur, rec.tahun);
    }
    pairs.push({ col: colMap.noBerkasUkur, val: valUkur, isDate: false });
  }
  if (allowed('nonUkur') && colMap.nonUkur > 0) {
    var valNonUkur = rec.nonUkur || '';
    if (colMap.tahun > 0 && colMap.noBerkas === -1) {
      valNonUkur = stripYearSuffixIfSeparate_(valNonUkur, rec.tahun);
    }
    pairs.push({ col: colMap.nonUkur, val: valNonUkur, isDate: false });
  }
  if (allowed('nama') && colMap.nama > 0) pairs.push({ col: colMap.nama, val: rec.nama || '', isDate: false });
  if (allowed('desa') && colMap.desa > 0) pairs.push({ col: colMap.desa, val: rec.desa || '', isDate: false });
  if (allowed('kecamatan') && colMap.kecamatan > 0) pairs.push({ col: colMap.kecamatan, val: rec.kecamatan || '', isDate: false });
  if (allowed('permohonan') && colMap.permohonan > 0) pairs.push({ col: colMap.permohonan, val: rec.permohonan || '', isDate: false });
  if (allowed('namaPU') && colMap.namaPU > 0) pairs.push({ col: colMap.namaPU, val: rec.namaPU || '', isDate: false });
  if (allowed('tglSPKISO') && colMap.tglSPK > 0) pairs.push({ col: colMap.tglSPK, val: rec.tglSPKISO || '', isDate: true });
  if (allowed('tglSetorPUISO') && colMap.tglSetorPU > 0) pairs.push({ col: colMap.tglSetorPU, val: rec.tglSetorPUISO || '', isDate: true });
  if (allowed('namaPG') && colMap.namaPG > 0) pairs.push({ col: colMap.namaPG, val: rec.namaPG || '', isDate: false });
  if (allowed('korsubTematikISO') && colMap.korsubTematik > 0) pairs.push({ col: colMap.korsubTematik, val: rec.korsubTematikISO || '', isDate: true });
  if (allowed('korsubSurveiISO') && colMap.korsubSurvei > 0) pairs.push({ col: colMap.korsubSurvei, val: rec.korsubSurveiISO || '', isDate: true });
  if (allowed('kasiISO') && colMap.kasi > 0) pairs.push({ col: colMap.kasi, val: rec.kasiISO || '', isDate: true });
  if (allowed('posisiAsli') && colMap.posisi > 0) pairs.push({ col: colMap.posisi, val: rec.posisiAsli || '', isDate: false });
  if (allowed('tanggalPosisiISO') && colMap.tanggalPosisi > 0) pairs.push({ col: colMap.tanggalPosisi, val: rec.tanggalPosisiISO || '', isDate: true });
  if (allowed('keterangan') && colMap.keterangan > 0) pairs.push({ col: colMap.keterangan, val: rec.keterangan || '', isDate: false });

  return pairs;
}

function handlePing_(ss, body) {
  var sheet = resolveTargetSheet_(ss, body.sheetName);
  var layout = detectOpnameLayout_(sheet);
  var sheetNames = ss.getSheets().map(function (s) { return s.getName(); });
  if (!layout) {
    return {
      ok: true,
      spreadsheetName: ss.getName(),
      sheetName: sheet.getName(),
      sheetNames: sheetNames,
      totalRows: 0,
    };
  }
  return {
    ok: true,
    spreadsheetName: ss.getName(),
    sheetName: sheet.getName(),
    sheetNames: sheetNames,
    totalRows: Math.max(0, layout.lastRow - layout.dataStartRow1 + 1),
  };
}

function handlePull_(ss, body) {
  var sheet = resolveTargetSheet_(ss, body.sheetName);
  var sheetNames = ss.getSheets().map(function (s) { return s.getName(); });
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    return {
      ok: true,
      spreadsheetName: ss.getName(),
      sheetName: sheet.getName(),
      sheetNames: sheetNames,
      matrix: [],
    };
  }

  var tz = ss.getSpreadsheetTimeZone() || 'Asia/Jakarta';
  var raw = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var matrix = raw.map(function (row) {
    return row.map(function (cell) {
      return formatMatrixCell_(cell, tz);
    });
  });

  return {
    ok: true,
    spreadsheetName: ss.getName(),
    sheetName: sheet.getName(),
    sheetNames: sheetNames,
    matrix: matrix,
  };
}

function writePairsToSheetRow_(sheet, layout, row1, pairs, tz, skipFormulasStats, isNewRow) {
  if (!pairs || pairs.length === 0) return;

  var i, pair, colIdx0, cell, existingVal, nextVal, curFmt;
  var rowRange = sheet.getRange(row1, 1, 1, layout.lastCol);
  var rowVals = rowRange.getValues()[0];
  var rowFormulas = isNewRow ? null : rowRange.getFormulas()[0];
  var rowFmts = rowRange.getNumberFormats()[0];

  if (isNewRow) {
    var dateColsToFormat = [];
    for (i = 0; i < pairs.length; i++) {
      pair = pairs[i];
      if (pair.col < 1 || pair.col > layout.lastCol) continue;
      colIdx0 = pair.col - 1;
      nextVal = pair.isDate
        ? parseIsoToCellValue_(pair.val, tz)
        : String(pair.val == null ? '' : pair.val);
      rowVals[colIdx0] = nextVal;
      if (pair.isDate && nextVal instanceof Date) {
        dateColsToFormat.push(pair.col);
      }
    }
    rowRange.setValues([rowVals]);
    for (i = 0; i < dateColsToFormat.length; i++) {
      sheet.getRange(row1, dateColsToFormat[i]).setNumberFormat(OPNAME_DATE_FORMAT);
    }
    return;
  }

  for (i = 0; i < pairs.length; i++) {
    pair = pairs[i];
    if (pair.col < 1 || pair.col > layout.lastCol) continue;
    colIdx0 = pair.col - 1;
    if (rowFormulas && rowFormulas[colIdx0]) {
      if (skipFormulasStats) skipFormulasStats.skippedFormulas++;
      continue;
    }
    existingVal = rowVals[colIdx0];
    if (pair.onlyIfNonEmptyOnUpdate && String(existingVal == null ? '' : existingVal).trim() === '') {
      continue;
    }
    nextVal = pair.isDate
      ? parseIsoToCellValue_(pair.val, tz)
      : String(pair.val == null ? '' : pair.val);
    curFmt = pair.isDate ? String(rowFmts[colIdx0] || '') : '';
    var valChanged = valuesDifferForBulk_(existingVal, nextVal, pair.isDate, tz);
    var needDateFmtFix = pair.isDate && nextVal instanceof Date && curFmt !== OPNAME_DATE_FORMAT;
    if (!valChanged && !needDateFmtFix) {
      continue;
    }
    cell = sheet.getRange(row1, pair.col);
    if (valChanged) {
      cell.setValue(nextVal);
    }
    if (pair.isDate && nextVal instanceof Date) {
      cell.setNumberFormat(OPNAME_DATE_FORMAT);
    }
  }
}

function handleUpdateBerkas_(ss, body) {
  return handleUpsertBerkas_(ss, body, { allowInsert: false });
}

function handleUpsertBerkas_(ss, body, options) {
  var rec = body.record || {};
  var sheet = resolveTargetSheet_(ss, body.sheetName);
  var layout = detectOpnameLayout_(sheet);
  if (!layout) {
    throw new Error('Header kolom OPNAME belum ditemukan pada sheet "' + sheet.getName() + '".');
  }

  var allowInsert = (options && options.allowInsert === false) ? false : body.allowInsert !== false;
  var tz = ss.getSpreadsheetTimeZone() || 'Asia/Jakarta';
  var targetRow1 = findMatchingRowFast_(sheet, layout, rec, {
    prevBerkas: body.prevBerkas || '',
    prevNoBerkas: body.prevNoBerkas || '',
    prevTahun: body.prevTahun || '',
    prevNoBerkasUkur: body.prevNoBerkasUkur || '',
    prevNonUkur: body.prevNonUkur || '',
    prevNama: body.prevNama || '',
  }, tz);
  var stats = { skippedFormulas: 0 };

  if (targetRow1 !== -1) {
    var patchPairs = buildFieldPairs_(rec, layout.colMap, Array.isArray(body.fields) ? body.fields : null);
    writePairsToSheetRow_(sheet, layout, targetRow1, patchPairs, tz, stats, false);
    return {
      ok: true,
      action: 'updated',
      rowExcel: targetRow1,
      skippedFormulas: stats.skippedFormulas,
    };
  }

  if (!allowInsert) {
    return {
      ok: false,
      action: 'not_found',
      message: 'Baris berkas "' + (body.prevBerkas || rec.berkas || '') + '" tidak ditemukan di sheet "' + sheet.getName() + '". Edit tidak menambah baris baru; sinkronkan ulang data dari Google Sheets terlebih dahulu.',
    };
  }

  var insertRow1 = layout.lastRow + 1;
  copyRowFormatFromSheet_(sheet, layout, insertRow1, 1);
  var fullPairs = buildFieldPairs_(rec, layout.colMap, null);
  writePairsToSheetRow_(sheet, layout, insertRow1, fullPairs, tz, stats, true);
  return {
    ok: true,
    action: 'inserted',
    rowExcel: insertRow1,
    skippedFormulas: stats.skippedFormulas,
  };
}

function handleDeleteBerkas_(ss, body) {
  var rec = body.record || {};
  var sheet = resolveTargetSheet_(ss, body.sheetName);
  var layout = detectOpnameLayout_(sheet);
  if (!layout) {
    return { ok: true, action: 'noop' };
  }

  var tz = ss.getSpreadsheetTimeZone() || 'Asia/Jakarta';
  var targetRow1 = findMatchingRowFast_(sheet, layout, rec, '', tz);
  if (targetRow1 === -1) {
    return { ok: true, action: 'noop' };
  }

  sheet.deleteRow(targetRow1);
  return {
    ok: true,
    action: 'deleted',
    rowExcel: targetRow1,
  };
}

function valuesDifferForBulk_(oldVal, nextVal, isDate, tz) {
  if (isDate) {
    var oldIso = oldVal instanceof Date && !isNaN(oldVal.getTime())
      ? Utilities.formatDate(oldVal, tz, 'yyyy-MM-dd')
      : String(oldVal == null ? '' : oldVal).trim();
    var nextIso = nextVal instanceof Date && !isNaN(nextVal.getTime())
      ? Utilities.formatDate(nextVal, tz, 'yyyy-MM-dd')
      : String(nextVal == null ? '' : nextVal).trim();
    return oldIso !== nextIso;
  }
  return String(oldVal == null ? '' : oldVal) !== String(nextVal == null ? '' : nextVal);
}

function extractRecordFromSheetRow_(rowArr, row1, colMap, tz) {
  var bStr = String(formatMatrixCell_(getRowCell_(rowArr, colMap.berkas), tz) || '').trim();
  var noStr = String(getRowCell_(rowArr, colMap.noBerkas) || '').trim();
  var thnStr = String(getRowCell_(rowArr, colMap.tahun) || '').trim();
  var ukurStr = String(getRowCell_(rowArr, colMap.noBerkasUkur) || '').trim();
  var nonUkurStr = String(getRowCell_(rowArr, colMap.nonUkur) || '').trim();

  var berkasFinal = ukurStr || nonUkurStr || bStr || (noStr && thnStr ? noStr + '/' + thnStr : noStr);
  return {
    rowExcel: row1,
    berkas: berkasFinal,
    noBerkas: noStr,
    tahun: thnStr,
    noBerkasUkur: ukurStr,
    nonUkur: nonUkurStr,
    nama: String(getRowCell_(rowArr, colMap.nama) || '').trim(),
    desa: String(getRowCell_(rowArr, colMap.desa) || '').trim(),
    kecamatan: String(getRowCell_(rowArr, colMap.kecamatan) || '').trim(),
    permohonan: String(getRowCell_(rowArr, colMap.permohonan) || '').trim(),
    namaPU: String(getRowCell_(rowArr, colMap.namaPU) || '').trim(),
    tglSPKISO: String(formatMatrixCell_(getRowCell_(rowArr, colMap.tglSPK), tz) || '').trim(),
    tglSetorPUISO: String(formatMatrixCell_(getRowCell_(rowArr, colMap.tglSetorPU), tz) || '').trim(),
    namaPG: String(getRowCell_(rowArr, colMap.namaPG) || '').trim(),
    korsubTematikISO: String(formatMatrixCell_(getRowCell_(rowArr, colMap.korsubTematik), tz) || '').trim(),
    korsubSurveiISO: String(formatMatrixCell_(getRowCell_(rowArr, colMap.korsubSurvei), tz) || '').trim(),
    kasiISO: String(formatMatrixCell_(getRowCell_(rowArr, colMap.kasi), tz) || '').trim(),
    posisiAsli: String(getRowCell_(rowArr, colMap.posisi) || '').trim(),
    tanggalPosisiISO: String(formatMatrixCell_(getRowCell_(rowArr, colMap.tanggalPosisi), tz) || '').trim(),
    keterangan: String(getRowCell_(rowArr, colMap.keterangan) || '').trim(),
  };
}

function isLocalOnlyWebhookUrl_(url) {
  return /^https?:\\/\\/(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\])(?::\\d+)?(\\/|$)/i.test(
    String(url || '').trim()
  );
}

function collectWebhookUrls_() {
  var candidates = [];
  var i;
  if (Array.isArray(CONFIG.SIMON_WEBHOOK_URLS)) {
    for (i = 0; i < CONFIG.SIMON_WEBHOOK_URLS.length; i++) {
      candidates.push(CONFIG.SIMON_WEBHOOK_URLS[i]);
    }
  }
  if (CONFIG.SIMON_WEBHOOK_URL) {
    candidates.push(CONFIG.SIMON_WEBHOOK_URL);
  }

  var out = [];
  for (i = 0; i < candidates.length; i++) {
    var u = String(candidates[i] == null ? '' : candidates[i]).trim();
    if (!u || !/^https?:\\/\\//i.test(u)) continue;
    if (isLocalOnlyWebhookUrl_(u)) continue;
    if (out.indexOf(u) === -1) out.push(u);
  }
  return out;
}

// Installable trigger opsional: sinkronisasi otomatis Google Sheets -> SIMON SPP saat sheet diedit
function onSimonSheetEdit(e) {
  try {
    var webhookUrls = collectWebhookUrls_();
    if (webhookUrls.length === 0) return;
    if (!e || !e.range) return;

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = e.range.getSheet();
    var targetSheet = resolveTargetSheet_(ss, '');
    if (sheet.getSheetId() !== targetSheet.getSheetId()) return;

    var layout = detectOpnameLayout_(sheet);
    if (!layout) return;

    var editedRow1 = e.range.getRow();
    if (editedRow1 < layout.dataStartRow1) return;

    var tz = ss.getSpreadsheetTimeZone() || 'Asia/Jakarta';
    var rowArr = sheet.getRange(editedRow1, 1, 1, layout.lastCol).getValues()[0];
    var rec = extractRecordFromSheetRow_(rowArr, editedRow1, layout.colMap, tz);
    if (!rec.berkas || !rec.nama) return;

    var payloadStr = JSON.stringify({
      token: CONFIG.BRIDGE_TOKEN,
      action: 'upsert_row',
      rowExcel: editedRow1,
      record: rec,
    });

    var tsSec = String(Math.floor(Date.now() / 1000));
    var sigBytes = Utilities.computeHmacSha256Signature(
      tsSec + '.' + payloadStr,
      CONFIG.BRIDGE_TOKEN,
      Utilities.Charset.UTF_8
    );
    var sigHex = sigBytes
      .map(function (b) {
        var v = b < 0 ? b + 256 : b;
        return (v < 16 ? '0' : '') + v.toString(16);
      })
      .join('');

    for (var w = 0; w < webhookUrls.length; w++) {
      try {
        UrlFetchApp.fetch(webhookUrls[w], {
          method: 'post',
          contentType: 'application/json',
          headers: {
            'X-Simon-Timestamp': tsSec,
            'X-Simon-Signature': 'sha256=' + sigHex,
          },
          muteHttpExceptions: true,
          payload: payloadStr,
        });
      } catch (fetchErr) {
        // Lanjut kirim ke URL webhook lain jika salah satu server gagal/offline
      }
    }
  } catch (err) {
    // Jangan ganggu pengguna Google Sheets jika server sementara offline
  }
}
`;
}
