export const ESRI_ATTRIBUTION = 'Citra © Esri, Maxar, Earthstar Geographics';

export const esriTileUrl = (z: number, x: number, y: number): string =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export interface SatTile {
  key: string;
  url: string;
  z: number;
  x: number;
  y: number;
  size: number;
}

/**
 * Menentukan level zoom tile Web Mercator (256px) berdasarkan skala proyeksi D3
 * dan kepadatan piksel efektif (px layar per unit viewBox × view.k × dpr).
 */
export function pilihZoomTile(
  projScale: number,
  effectivePxPerUnit: number,
  minZ = 9,
  maxZ = 18
): number {
  const tilesAcrossWorld = (projScale * 2 * Math.PI * effectivePxPerUnit) / 256;
  if (!Number.isFinite(tilesAcrossWorld) || tilesAcrossWorld <= 0) {
    return minZ;
  }
  const raw = Math.round(Math.log2(tilesAcrossWorld));
  return Math.max(minZ, Math.min(maxZ, raw));
}

export interface HitungTileSatelitOptions {
  projScale: number;
  projTranslate: [number, number];
  z: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  maxTiles?: number;
}

/**
 * Menghitung daftar tile citra satelit Esri World Imagery yang menutupi
 * kotak pandang [minX..maxX, minY..maxY] dalam koordinat konten viewBox D3 geoMercator.
 * Jika jumlah tile melebihi maxTiles, level zoom otomatis diturunkan agar hemat bandwidth & DOM.
 */
export function hitungTileSatelit({
  projScale,
  projTranslate,
  z,
  minX,
  minY,
  maxX,
  maxY,
  maxTiles = 80,
}: HitungTileSatelitOptions): SatTile[] {
  if (!Number.isFinite(projScale) || projScale <= 0) return [];
  const [tx, ty] = projTranslate;
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return [];

  const x0 = Math.min(minX, maxX);
  const x1 = Math.max(minX, maxX);
  const y0 = Math.min(minY, maxY);
  const y1 = Math.max(minY, maxY);

  const worldSize = projScale * 2 * Math.PI;
  const originX = tx - projScale * Math.PI;
  const originY = ty - projScale * Math.PI;

  let curZ = Math.max(0, Math.min(18, Math.floor(z)));

  while (curZ >= 0) {
    const n = 2 ** curZ;
    const size = worldSize / n;

    const rawIMin = Math.floor((x0 - originX) / size);
    const rawIMax = Math.floor((x1 - originX) / size);
    const rawJMin = Math.floor((y0 - originY) / size);
    const rawJMax = Math.floor((y1 - originY) / size);

    if (rawIMax < 0 || rawIMin >= n || rawJMax < 0 || rawJMin >= n) {
      return [];
    }

    const iMin = Math.max(0, rawIMin);
    const iMax = Math.min(n - 1, rawIMax);
    const jMin = Math.max(0, rawJMin);
    const jMax = Math.min(n - 1, rawJMax);

    const count = (iMax - iMin + 1) * (jMax - jMin + 1);
    if (count <= maxTiles || curZ === 0) {
      const tiles: SatTile[] = [];
      for (let j = jMin; j <= jMax; j++) {
        const tileY = originY + j * size;
        for (let i = iMin; i <= iMax; i++) {
          const tileX = originX + i * size;
          tiles.push({
            key: `${curZ}/${i}/${j}`,
            url: esriTileUrl(curZ, i, j),
            z: curZ,
            x: tileX,
            y: tileY,
            size,
          });
        }
      }
      return tiles;
    }

    curZ -= 1;
  }

  return [];
}
