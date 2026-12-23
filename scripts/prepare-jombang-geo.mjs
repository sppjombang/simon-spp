#!/usr/bin/env node
/**
 * Skrip preprocessing peta batas administrasi desa/kelurahan Kabupaten Jombang (3517).
 *
 * Penggunaan:
 *   node scripts/prepare-jombang-geo.mjs                # Unduh HDX-BPS-2020 & bangun TopoJSON + audit
 *   node scripts/prepare-jombang-geo.mjs --input foo.geojson  # Pakai ekspor GeoJSON lokal (mis. dari QGIS)
 *   node scripts/prepare-jombang-geo.mjs --audit-only   # Audit ulang file TopoJSON yang sudah ada
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as topojsonClient from 'topojson-client';
import * as topojsonServer from 'topojson-server';
import * as topojsonSimplify from 'topojson-simplify';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'public', 'geo', 'jombang-desa.topojson');
const DEFAULT_GEOJSON_URL =
  'https://raw.githubusercontent.com/JfrAziz/indonesia-district/master/id35_jawa_timur/id3517_jombang/id3517_jombang.geojson';

function stripToKey(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^(DESA|DS\.?|KELURAHAN|KEL\.?)\s+/i, '')
    .replace(/[^A-Z0-9]/g, '');
}

function cleanDisplayName(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeKecamatanLabel(raw) {
  const key = stripToKey(raw);
  // Standarisasi nama kecamatan sesuai standar SIMON SPP (normalisasiKecamatan tanpa spasi)
  return key || cleanDisplayName(raw).toUpperCase();
}

function extractProps(rawProps, idx) {
  const p = rawProps || {};
  const rawDesa =
    p.village || p.WADMKD || p.NAMOBJ || p.DESA || p.desa || p.NAME_4 || `Desa ${idx + 1}`;
  const rawKec =
    p.district || p.WADMKC || p.KECAMATAN || p.kecamatan || p.NAME_3 || 'JOMBANG';
  const rawKodeDesa =
    p.village_code || p.KDPPUM || p.KDCPUM || p.ID_DESA || p.kodeDesa || `id3517-${idx + 1}`;
  const rawKodeKec = p.district_code || p.KDPKAB || p.kodeKec || normalizeKecamatanLabel(rawKec);

  const kecamatan = normalizeKecamatanLabel(rawKec);
  const desaDisplay = cleanDisplayName(rawDesa).toUpperCase();
  const isKawasanHutan =
    String(rawKodeDesa).endsWith('999') || /^PERHUTANI$/i.test(desaDisplay);
  const key = `${kecamatan}::${stripToKey(rawDesa)}`;

  return {
    id: String(rawKodeDesa),
    kodeDesa: String(rawKodeDesa),
    kodeKec: String(rawKodeKec),
    desa: desaDisplay,
    kecamatan,
    key,
    isKawasanHutan,
  };
}

function parseArgs(argv) {
  const args = { input: null, auditOnly: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input' && argv[i + 1]) {
      args.input = path.resolve(argv[i + 1]);
      i++;
    } else if (argv[i] === '--audit-only' || argv[i] === '--audit') {
      args.auditOnly = true;
    }
  }
  return args;
}

async function loadRawGeoJson(inputPath) {
  if (inputPath) {
    console.log(`Membaca GeoJSON lokal: ${inputPath}`);
    return JSON.parse(await fs.readFile(inputPath, 'utf8'));
  }
  console.log(`Mengunduh GeoJSON Kabupaten Jombang (3517): ${DEFAULT_GEOJSON_URL}`);
  const res = await fetch(DEFAULT_GEOJSON_URL, {
    headers: { 'User-Agent': 'simon-spp-geo-builder/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Gagal mengunduh GeoJSON (HTTP ${res.status})`);
  }
  return res.json();
}

function buildOptimizedTopoJson(rawGeo) {
  const features = (rawGeo.features || [])
    .filter((f) => f && f.geometry)
    .map((f, idx) => ({
      type: 'Feature',
      id: extractProps(f.properties, idx).id,
      properties: extractProps(f.properties, idx),
      geometry: f.geometry,
    }));

  if (features.length === 0) {
    throw new Error('GeoJSON tidak memiliki fitur geometri yang valid.');
  }

  const fc = { type: 'FeatureCollection', features };

  // 1. Konversi ke TopoJSON (berbagi busur batas antar-desa agar bebas celah)
  let topo = topojsonServer.topology({ desa: fc });

  // 2. Simplifikasi topologi yang halus (menjaga detail batas desa tanpa celah, ukuran ~140-220 KB)
  topo = topojsonSimplify.presimplify(topo);
  const minWeight = topojsonSimplify.quantile(topo, 0.12);
  topo = topojsonSimplify.simplify(topo, minWeight);

  // 3. Kuantisasi presisi tinggi (1e5 ~ 1 meter pada skala Kabupaten Jombang)
  topo = topojsonClient.quantize(topo, 1e5);

  // 4. Gabungkan busur poligon desa per kecamatan (0 byte busur tambahan!)
  const desaGeoms = topo.objects.desa.geometries;
  const byKec = new Map();
  for (const g of desaGeoms) {
    const kec = g.properties.kecamatan;
    if (!byKec.has(kec)) byKec.set(kec, []);
    byKec.get(kec).push(g);
  }

  const kecGeometries = [];
  for (const [kec, geoms] of byKec.entries()) {
    const merged = topojsonClient.mergeArcs(topo, geoms);
    merged.id = kec;
    merged.properties = {
      id: kec,
      kecamatan: kec,
      jumlahDesa: geoms.filter((g) => !g.properties.isKawasanHutan).length,
    };
    kecGeometries.push(merged);
  }

  topo.objects.kecamatan = {
    type: 'GeometryCollection',
    geometries: kecGeometries,
  };

  return topo;
}

async function runAudit(topo) {
  const desaFeatures = topojsonClient.feature(topo, topo.objects.desa).features;
  const kecFeatures = topojsonClient.feature(topo, topo.objects.kecamatan).features;
  const featureByKey = new Map(desaFeatures.map((f) => [f.properties.key, f.properties]));

  console.log(
    `\nTopoJSON siap: ${desaFeatures.length} desa/kelurahan, ${kecFeatures.length} kecamatan.`
  );

  // Audit terhadap data state aktif (jika ada) dan seed payload
  const datasets = [];
  const statePath = path.join(ROOT, 'data', 'simon-spp-state.json');
  try {
    const state = JSON.parse(await fs.readFile(statePath, 'utf8'));
    if (Array.isArray(state.daftarBerkas)) {
      datasets.push({
        name: 'data/simon-spp-state.json',
        rows: state.daftarBerkas.map((b) => ({
          kec: normalizeKecamatanLabel(b.kecamatan || b.kecamatanAsli),
          desaRaw: b.desa || '',
          desaKey: stripToKey(b.desa || ''),
        })),
      });
    }
  } catch {
    // opsional
  }

  const seedPath = path.join(ROOT, 'src', 'data', 'opname-payload.json');
  try {
    const seed = JSON.parse(await fs.readFile(seedPath, 'utf8'));
    if (Array.isArray(seed.records)) {
      datasets.push({
        name: 'src/data/opname-payload.json',
        rows: seed.records.map((r) => ({
          kec: normalizeKecamatanLabel(r[4] || ''),
          desaRaw: r[3] || '',
          desaKey: stripToKey(r[3] || ''),
        })),
      });
    }
  } catch {
    // opsional
  }

  for (const ds of datasets) {
    let matched = 0;
    const unmatched = new Map();
    for (const row of ds.rows) {
      const k = `${row.kec}::${row.desaKey}`;
      if (featureByKey.has(k)) {
        matched += 1;
      } else {
        const label = `${row.kec} | ${cleanDisplayName(row.desaRaw).toUpperCase()}`;
        unmatched.set(label, (unmatched.get(label) || 0) + 1);
      }
    }
    const pct = ds.rows.length ? ((matched / ds.rows.length) * 100).toFixed(2) : '0.00';
    console.log(
      `\nAudit [${ds.name}]: ${matched}/${ds.rows.length} berkas cocok langsung (${pct}%), ${unmatched.size} pasangan unik belum cocok:`
    );
    const sorted = [...unmatched.entries()].sort((a, b) => b[1] - a[1]);
    for (const [pair, count] of sorted) {
      // Cari kandidat nama desa mirip pada kecamatan yang sama (atau lintas kecamatan)
      const [kec, desa] = pair.split(' | ');
      const desaKey = stripToKey(desa);
      const sameKec = desaFeatures
        .filter((f) => f.properties.kecamatan === kec)
        .map((f) => f.properties.desa);
      const crossMatch = desaFeatures
        .filter((f) => stripToKey(f.properties.desa) === desaKey)
        .map((f) => `${f.properties.kecamatan}::${f.properties.desa}`);
      const hint = crossMatch.length
        ? ` -> ada di: ${crossMatch.join(', ')}`
        : sameKec.length
        ? ` -> kec valid (${sameKec.length} desa)`
        : ' -> KECAMATAN TIDAK DIKENAL';
      console.log(`  - (${count}x) ${pair}${hint}`);
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let topo;

  if (args.auditOnly) {
    topo = JSON.parse(await fs.readFile(OUTPUT_PATH, 'utf8'));
  } else {
    const rawGeo = await loadRawGeoJson(args.input);
    topo = buildOptimizedTopoJson(rawGeo);
    await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
    const serialized = JSON.stringify(topo);
    await fs.writeFile(OUTPUT_PATH, serialized, 'utf8');
    console.log(
      `Berhasil menyimpan ${path.relative(ROOT, OUTPUT_PATH)} (${(
        Buffer.byteLength(serialized) / 1024
      ).toFixed(1)} KB)`
    );
  }

  await runAudit(topo);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
