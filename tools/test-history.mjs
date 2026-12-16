// Checks the Historical view's shared code on made-up data: the file format, the dot style, the tiles, and the trend
// (finds a place whose quakes really did speed up, and nothing where they didn't).  node tools/test-history.mjs
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodeQuakes, decodeQuakes, regionOf, dotRadius, dotColorHex, HIST_COLORS, mercPx, encodeHeat, decodeHeat, heatWeight } from '../js/analysis/history-codec.js';
import { magColor } from '../js/util.js';
import { computeTrend, poissonTail, findRecords, YEAR_MS } from '../js/analysis/history.js';
import { drawZoom } from './history-tiles.mjs';

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let ok = 0; const t = (name, f) => { f(); ok++; console.log('ok', name); };

t('file round trip', () => {
  const q = Array.from({ length: 2000 }, () => ({ time: Date.UTC(1900, 0, 1) + rnd() * 126 * YEAR_MS, lat: rnd() * 170 - 85, lon: rnd() * 360 - 180, depth: rnd() * 700 - 3, mag: 4 + rnd() * 5 }));
  const d = decodeQuakes(zlib.gunzipSync(zlib.gzipSync(encodeQuakes(q))));
  const s = [...q].sort((a, b) => a.time - b.time);
  assert.equal(d.n, 2000);
  for (let i = 0; i < d.n; i++) {
    assert.ok(Math.abs(d.time[i] - s[i].time) <= 500, 'time to the second');
    assert.ok(Math.abs(d.lat[i] - s[i].lat) <= 0.006 && Math.abs(d.lon[i] - s[i].lon) <= 0.006, 'place to 0.01 degree');
    assert.ok(Math.abs(d.depth[i] - s[i].depth) <= 0.06 && Math.abs(d.mag[i] - s[i].mag) <= 0.006, 'depth and size');
  }
  assert.ok(encodeQuakes(q).length <= 16 + 2000 * 12, '8 bytes a quake plus the time gaps (4 bytes here, 1-2 in the real catalogue)');
});

t('dot style', () => {
  assert.equal(dotRadius(4), 2); assert.equal(dotRadius(8), 15); assert.equal(dotRadius(3), 2); assert.equal(dotRadius(9.5), 15);
  assert.deepEqual(HIST_COLORS, [magColor(1), magColor(3), magColor(4.5), magColor(6)], "the site's four colours, in the same order");
  assert.deepEqual([4, 4.99, 5, 5.9, 6, 6.95, 7, 9.1].map(dotColorHex), [0, 0, 1, 1, 2, 2, 3, 3].map(i => HIST_COLORS[i]), 'one colour per magnitude step');
  assert.deepEqual(mercPx(0, 0, 0).map(Math.round), [128, 128]);
  assert.equal(regionOf(35.7, 139.7), '28_12');   // Tokyo, zoom-5 tile 28/12
  assert.equal(regionOf(0, 180), '31_16'); assert.equal(regionOf(0, -180), '0_16');
});

t('tiles', () => {
  const q = [{ lat: 0, lon: 0, depth: 10, mag: 6 }, { lat: 0, lon: 179.99, depth: 600, mag: 8 }];
  const z0 = drawZoom(q, 0), z2 = drawZoom(q, 2);
  assert.deepEqual([...z0.keys()], ['0/0']);
  assert.ok(z2.has('1/1') && z2.has('2/1') && z2.has('2/2'), 'a dot on a tile corner is drawn on each tile it touches');
  assert.ok(z2.has('3/1') && z2.has('0/1'), 'a dot on the date line is drawn on both sides');
  for (const png of z2.values()) assert.equal(png.readUInt32BE(0), 0x89504e47);
});

t('chance', () => {
  assert.ok(Math.abs(poissonTail(1, 0.5) - (1 - Math.exp(-0.5))) < 1e-12);
  assert.ok(Math.abs(poissonTail(3, 2) - (1 - Math.exp(-2) * (1 + 2 + 2))) < 1e-12);
});

t('trend', () => {
  // 40 steady places; one of them (10, 120) has four times its rate in the last 10 years. (Packed into a few km, a burst
  // like that would mostly link up as one sequence and count far less: independent quakes are what is counted.)
  const now = Date.UTC(2026, 6, 1), q = [];
  const places = Array.from({ length: 40 }, (_, k) => [k === 0 ? 10 : rnd() * 120 - 60, k === 0 ? 120 : rnd() * 360 - 180, 0.4 + rnd() * 0.6]);   // M5+ a year, over 2 x 2 degrees
  for (const [lat, lon, rate] of places) for (let y = 1976; y < 2026.5; y += 1 / 12) {
    const boost = lat === 10 && lon === 120 && y >= 2016.5 ? 4 : 1;
    const n = rate * boost / 12 * 10;   // M4+ a month (10 x the M5+ rate)
    for (let k = 0; k < Math.floor(n) + (rnd() < n % 1 ? 1 : 0); k++) q.push({ time: Date.UTC(1970, 0, 1) + (y - 1970 + rnd() / 12) * YEAR_MS, lat: lat + (rnd() - 0.5) * 2, lon: lon + (rnd() - 0.5) * 2, depth: 15, mag: 4 - Math.log10(rnd()) });
  }
  q.sort((a, b) => a.time - b.time);
  const r = computeTrend(q.filter(e => e.time < now), now);
  assert.ok(r.cells.length > 0, 'the place that sped up is found');
  assert.ok(r.cells.every(([lat, lon]) => Math.abs(lat - 10) < 2 && Math.abs(lon - 120) < 2), 'and nowhere else: ' + JSON.stringify(r.cells.slice(0, 3)));
  assert.ok(r.summary.length > 0 && r.summary.every(s => s[2] >= s[3]));
  const rec = findRecords(q); assert.ok(rec.reduce((a, b) => a + b, 0) > q.length * 0.8, 'no aftershocks here, so almost all count');
});
t('heat map file: cells add up, sizes weigh as on the live heat map, the date line wraps', () => {
  const q = [{ lat: 10.1, lon: 20.2, mag: 4 }, { lat: 10.4, lon: 20.4, mag: 7 }, { lat: -0.1, lon: 179.9, mag: 5 }, { lat: 0, lon: -180, mag: 5 }];
  const h = decodeHeat(encodeHeat(q));
  assert.equal(h.n, 3);
  const at = (la, lo) => { for (let i = 0; i < h.n; i++) if (Math.abs(h.lat[i] - la) < 0.3 && Math.abs(h.lon[i] - lo) < 0.3) return h.weight[i]; return 0; };
  assert.ok(Math.abs(at(10.25, 20.25) - (heatWeight(4) + heatWeight(7))) < 0.1, 'two quakes in one cell');
  assert.ok(at(-0.25, 179.75) > 0 && at(0.25, -179.75) > 0, 'both sides of the date line');
  assert.ok(heatWeight(7) === 1 && heatWeight(4) < heatWeight(5));
});
console.log(`${ok} checks passed`);
