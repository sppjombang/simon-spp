import { describe, expect, it } from 'vitest';
import { geoMercator } from 'd3-geo';
import {
  ESRI_ATTRIBUTION,
  esriTileUrl,
  hitungTileSatelit,
  pilihZoomTile,
} from '@/lib/satellite-tiles';

function tileToLon(i: number, n: number): number {
  return (i / n) * 360 - 180;
}

function tileToLat(j: number, n: number): number {
  const rad = Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n)));
  return (rad * 180) / Math.PI;
}

describe('satellite-tiles (Esri World Imagery / D3 geoMercator)', () => {
  it('menyusun URL tile Esri dengan urutan /{z}/{y}/{x} dan atribusi resmi', () => {
    const url = esriTileUrl(12, 3291, 2128);
    expect(url).toBe(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/12/2128/3291'
    );
    expect(ESRI_ATTRIBUTION).toContain('Esri');
  });

  it('menyelaraskan koordinat sudut tile dengan proyeksi d3 geoMercator (presisi < 1e-6)', () => {
    // Proyeksi tipikal Kabupaten Jombang (~112.23 E, -7.55 S) ke viewBox 900x720
    const projection = geoMercator().scale(65000).translate([-126800, -8200]);
    const projScale = projection.scale();
    const projTranslate = projection.translate() as [number, number];

    const center = projection([112.233, -7.546])!;
    const tiles = hitungTileSatelit({
      projScale,
      projTranslate,
      z: 13,
      minX: center[0] - 250,
      minY: center[1] - 200,
      maxX: center[0] + 250,
      maxY: center[1] + 200,
      maxTiles: 80,
    });

    expect(tiles.length).toBeGreaterThan(0);

    for (const tile of tiles.slice(0, 8)) {
      const [zStr, iStr, jStr] = tile.key.split('/');
      const z = Number(zStr);
      const i = Number(iStr);
      const j = Number(jStr);
      const n = 2 ** z;

      const topLeft = projection([tileToLon(i, n), tileToLat(j, n)])!;
      const bottomRight = projection([tileToLon(i + 1, n), tileToLat(j + 1, n)])!;

      const tol = Math.max(1, tile.size) * 1e-6;
      expect(Math.abs(tile.x - topLeft[0])).toBeLessThan(tol);
      expect(Math.abs(tile.y - topLeft[1])).toBeLessThan(tol);
      expect(Math.abs(tile.x + tile.size - bottomRight[0])).toBeLessThan(tol);
      expect(Math.abs(tile.y + tile.size - bottomRight[1])).toBeLessThan(tol);
      expect(tile.url).toBe(esriTileUrl(z, i, j));
    }
  });

  it('menurunkan level zoom otomatis saat jumlah tile melebihi maxTiles', () => {
    const projection = geoMercator().scale(65000).translate([-126800, -8200]);
    const center = projection([112.233, -7.546])!;

    const tiles = hitungTileSatelit({
      projScale: projection.scale(),
      projTranslate: projection.translate() as [number, number],
      z: 17,
      minX: center[0] - 400,
      minY: center[1] - 300,
      maxX: center[0] + 400,
      maxY: center[1] + 300,
      maxTiles: 25,
    });

    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThanOrEqual(25);
    expect(tiles[0].z).toBeLessThan(17);
  });

  it('membatasi pilihZoomTile pada rentang [minZ, maxZ]', () => {
    expect(pilihZoomTile(65000, 0.0001, 9, 18)).toBe(9);
    expect(pilihZoomTile(65000, 500, 9, 18)).toBe(18);
    expect(pilihZoomTile(65000, 1, 9, 18)).toBeGreaterThanOrEqual(9);
    expect(pilihZoomTile(65000, 1, 9, 18)).toBeLessThanOrEqual(18);
    expect(pilihZoomTile(65000, 0, 9, 18)).toBe(9);
  });
});
