/**
 * Menghasilkan skrip Google Apps Script (`Code.gs`) untuk koneksi 2 arah Google Sheets <-> SIMON SPP.
 */
export function generateAppsScriptBridgeCode(options: {
  token: string;
  defaultSheetName?: string;
  webhookUrl?: string;
}): string {
  const tokenJson = JSON.stringify(
    String(options.token || 'GANTI_TOKEN_RAHASIA_MIN_16_KARAKTER').trim()
  );
  const sheetNameJson = JSON.stringify(
    String(options.defaultSheetName || 'OPNAME').trim() || 'OPNAME'
  );
  const webhookJson = JSON.stringify(String(options.webhookUrl || '').trim());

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
  SIMON_WEBHOOK_URL: ${webhookJson},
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
    if (action === 'bulk_push') {
      return jsonResponse_(withScriptLock_(function () {
        return handleBulkPush_(ss, body);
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
    if ((hdr.indexOf('BERKAS') !== -1 || hdr.indexOf('NO BERKAS') !== -1 || hdr.indexOf('NO. BERKAS') !== -1) && hdr.indexOf('POSISI') !== -1) {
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
    tglSetorPU: cariKolom(['TGL Setor PU', 'Tanggal Setor PU'], false),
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

function extractRowKeys_(rowArr, colMap) {
  var keys = [];
  var bVal = normKey_(getRowCell_(rowArr, colMap.berkas));
  var noVal = normKey_(getRowCell_(rowArr, colMap.noBerkas));
  var thnVal = normKey_(getRowCell_(rowArr, colMap.tahun));
  var ukurVal = normKey_(getRowCell_(rowArr, colMap.noBerkasUkur));
  var nonUkurVal = normKey_(getRowCell_(rowArr, colMap.nonUkur));

  if (bVal) keys.push(bVal);
  if (noVal && thnVal && noVal.indexOf('/') === -1) keys.push(noVal + '/' + thnVal);
  else if (noVal) keys.push(noVal);
  if (ukurVal) keys.push(ukurVal);
  if (nonUkurVal) keys.push(nonUkurVal);
  return keys;
}

function buildRecordKeys_(rec, prevBerkas) {
  var keys = [];
  if (prevBerkas) keys.push(normKey_(prevBerkas));
  if (rec.berkas) keys.push(normKey_(rec.berkas));
  if (rec.noBerkas && rec.tahun) keys.push(normKey_(rec.noBerkas + '/' + rec.tahun));
  if (rec.noBerkasUkur) keys.push(normKey_(rec.noBerkasUkur));
  if (rec.nonUkur) keys.push(normKey_(rec.nonUkur));
  return keys.filter(function (v, idx, arr) {
    return Boolean(v) && arr.indexOf(v) === idx;
  });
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

function findMatchingRowFast_(sheet, layout, rec, prevBerkas) {
  var targetKeys = buildRecordKeys_(rec, prevBerkas);
  var colMap = layout.colMap;
  if (targetKeys.length === 0 || layout.lastRow < layout.dataStartRow1) return -1;

  if (typeof rec.rowExcel === 'number' && rec.rowExcel >= layout.dataStartRow1 && rec.rowExcel <= layout.lastRow) {
    var singleRow = sheet.getRange(rec.rowExcel, 1, 1, layout.lastCol).getValues()[0];
    if (hasKeyOverlap_(extractRowKeys_(singleRow, colMap), targetKeys)) {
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

  for (var i = sliceVals.length - 1; i >= 0; i--) {
    var rKeys = extractRowKeys_(sliceVals[i], offsetColMap);
    if (hasKeyOverlap_(rKeys, targetKeys)) {
      return layout.dataStartRow1 + i;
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

  var pairs = [];
  if (colMap.berkas > 0 && (allowed('berkas') || allowed('noBerkas') || allowed('tahun'))) {
    pairs.push({ col: colMap.berkas, val: rec.berkas || '', isDate: false });
  }
  if (colMap.noBerkas > 0 && colMap.tahun > 0) {
    if (allowed('noBerkas')) pairs.push({ col: colMap.noBerkas, val: rec.noBerkas || '', isDate: false });
    if (allowed('tahun')) pairs.push({ col: colMap.tahun, val: rec.tahun || '', isDate: false });
  } else if (colMap.noBerkas > 0 && (allowed('noBerkas') || allowed('tahun') || allowed('berkas'))) {
    pairs.push({ col: colMap.noBerkas, val: rec.berkas || '', isDate: false });
  }
  if (allowed('noBerkasUkur') && colMap.noBerkasUkur > 0) {
    var valUkur = rec.noBerkasUkur || ((colMap.noBerkas === -1 && colMap.berkas === -1 && !rec.nonUkur) ? (rec.berkas || '') : '');
    pairs.push({ col: colMap.noBerkasUkur, val: valUkur, isDate: false });
  }
  if (allowed('nonUkur') && colMap.nonUkur > 0) {
    pairs.push({ col: colMap.nonUkur, val: rec.nonUkur || '', isDate: false });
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

function handleUpsertBerkas_(ss, body) {
  var rec = body.record || {};
  var sheet = resolveTargetSheet_(ss, body.sheetName);
  var layout = detectOpnameLayout_(sheet);
  if (!layout) {
    throw new Error('Header kolom OPNAME belum ditemukan pada sheet "' + sheet.getName() + '".');
  }

  var tz = ss.getSpreadsheetTimeZone() || 'Asia/Jakarta';
  var targetRow1 = findMatchingRowFast_(sheet, layout, rec, body.prevBerkas || '');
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

  var targetRow1 = findMatchingRowFast_(sheet, layout, rec, '');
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

function handleBulkPush_(ss, body) {
  var records = Array.isArray(body.records) ? body.records : [];
  var sheet = resolveTargetSheet_(ss, body.sheetName);
  var layout = detectOpnameLayout_(sheet);
  if (!layout) {
    throw new Error('Header kolom OPNAME belum ditemukan pada sheet "' + sheet.getName() + '".');
  }
  if (records.length === 0) {
    return { ok: true, updated: 0, inserted: 0, skippedFormulas: 0 };
  }

  var tz = ss.getSpreadsheetTimeZone() || 'Asia/Jakarta';
  var range = sheet.getRange(1, 1, layout.lastRow, layout.lastCol);
  var values = range.getValues();
  var formulas = range.getFormulas();

  var keyToRow0 = {};
  var r0, rowKeys, k;
  for (r0 = layout.dataStartRow1 - 1; r0 < values.length; r0++) {
    rowKeys = extractRowKeys_(values[r0], layout.colMap);
    for (k = 0; k < rowKeys.length; k++) {
      keyToRow0[rowKeys[k]] = r0;
    }
  }

  var updatedCount = 0;
  var skippedFormulas = 0;
  var dirtyRow0Map = {};
  var newRows = [];
  var i, rec, recKeys, targetRow0, pairs, p, pair, col0, nextVal;

  for (i = 0; i < records.length; i++) {
    rec = records[i];
    if (!rec) continue;
    recKeys = buildRecordKeys_(rec, '');
    targetRow0 = -1;

    if (typeof rec.rowExcel === 'number' && rec.rowExcel >= layout.dataStartRow1 && rec.rowExcel <= values.length) {
      var candidateKeys = extractRowKeys_(values[rec.rowExcel - 1], layout.colMap);
      if (hasKeyOverlap_(candidateKeys, recKeys)) {
        targetRow0 = rec.rowExcel - 1;
      }
    }
    if (targetRow0 === -1) {
      for (k = 0; k < recKeys.length; k++) {
        if (typeof keyToRow0[recKeys[k]] === 'number') {
          targetRow0 = keyToRow0[recKeys[k]];
          break;
        }
      }
    }

    pairs = buildFieldPairs_(rec, layout.colMap, null);

    if (targetRow0 !== -1) {
      var rowChanged = false;
      for (p = 0; p < pairs.length; p++) {
        pair = pairs[p];
        if (pair.col < 1) continue;
        col0 = pair.col - 1;
        if (formulas[targetRow0][col0]) {
          skippedFormulas++;
          continue;
        }
        nextVal = pair.isDate ? parseIsoToCellValue_(pair.val, tz) : String(pair.val == null ? '' : pair.val);
        if (valuesDifferForBulk_(values[targetRow0][col0], nextVal, pair.isDate, tz)) {
          values[targetRow0][col0] = nextVal;
          rowChanged = true;
        }
      }
      if (rowChanged) {
        dirtyRow0Map[targetRow0] = true;
        updatedCount++;
      }
    } else {
      var blankRow = [];
      for (col0 = 0; col0 < layout.lastCol; col0++) blankRow.push('');
      for (p = 0; p < pairs.length; p++) {
        pair = pairs[p];
        if (pair.col < 1 || pair.col > layout.lastCol) continue;
        blankRow[pair.col - 1] = pair.isDate ? parseIsoToCellValue_(pair.val, tz) : String(pair.val == null ? '' : pair.val);
      }
      newRows.push(blankRow);
    }
  }

  var dirtyIndices = Object.keys(dirtyRow0Map).map(Number);
  if (dirtyIndices.length > 0) {
    if (dirtyIndices.length > 120) {
      var c0;
      for (r0 = layout.dataStartRow1 - 1; r0 < values.length; r0++) {
        for (c0 = 0; c0 < layout.lastCol; c0++) {
          if (formulas[r0][c0]) values[r0][c0] = formulas[r0][c0];
        }
      }
      sheet.getRange(layout.dataStartRow1, 1, values.length - layout.dataStartRow1 + 1, layout.lastCol)
        .setValues(values.slice(layout.dataStartRow1 - 1));
    } else {
      for (i = 0; i < dirtyIndices.length; i++) {
        r0 = dirtyIndices[i];
        var merged = values[r0].slice();
        for (var cIdx = 0; cIdx < layout.lastCol; cIdx++) {
          if (formulas[r0][cIdx]) merged[cIdx] = formulas[r0][cIdx];
        }
        sheet.getRange(r0 + 1, 1, 1, layout.lastCol).setValues([merged]);
      }
    }
  }

  if (newRows.length > 0) {
    copyRowFormatFromSheet_(sheet, layout, layout.lastRow + 1, newRows.length);
    sheet.getRange(layout.lastRow + 1, 1, newRows.length, layout.lastCol).setValues(newRows);
    var dateColsBulk = [
      layout.colMap.tglSPK,
      layout.colMap.tglSetorPU,
      layout.colMap.korsubTematik,
      layout.colMap.korsubSurvei,
      layout.colMap.kasi,
      layout.colMap.tanggalPosisi,
    ];
    for (var dc = 0; dc < dateColsBulk.length; dc++) {
      if (dateColsBulk[dc] > 0) {
        sheet.getRange(layout.lastRow + 1, dateColsBulk[dc], newRows.length, 1).setNumberFormat(OPNAME_DATE_FORMAT);
      }
    }
  }

  return {
    ok: true,
    updated: updatedCount,
    inserted: newRows.length,
    skippedFormulas: skippedFormulas,
  };
}

function extractRecordFromSheetRow_(rowArr, row1, colMap, tz) {
  var bStr = String(getRowCell_(rowArr, colMap.berkas) || '').trim();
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

// Installable trigger opsional: sinkronisasi otomatis Google Sheets -> SIMON SPP saat sheet diedit
function onSimonSheetEdit(e) {
  try {
    if (!CONFIG.SIMON_WEBHOOK_URL || !/^https?:\\/\\//i.test(CONFIG.SIMON_WEBHOOK_URL)) {
      return;
    }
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

    UrlFetchApp.fetch(CONFIG.SIMON_WEBHOOK_URL, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        token: CONFIG.BRIDGE_TOKEN,
        action: 'upsert_row',
        rowExcel: editedRow1,
        record: rec,
      }),
    });
  } catch (err) {
    // Jangan ganggu pengguna Google Sheets jika server sementara offline
  }
}
`;
}
