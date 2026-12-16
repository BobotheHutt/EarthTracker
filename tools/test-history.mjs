// Checks the Historical view's shared code on made-up data: the file format, the dot style, the tiles, and the trend
// (finds a place whose quakes really did speed up, and nothing where they didn't).  node tools/test-history.mjs
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodeQuakes, decodeQuakes, regionOf, dotRadius, dotColorHex, HIST_COLORS, mercPx, encodeHeat, decodeHeat, heatWeight } from '../js/analysis/history-codec.js';
import { magColor } from '../js/util.js';
import { computeTrend, poissonTail, findRecords, YEAR_MS } from '../js/analysis/history.js';
import { drawZoom } from './history-tiles.mjs';
import { MAG_STATIONS, spikeExcess, spikeEvents, followUp, normalChance } from '../js/analysis/mag-spikes.js';
import { akiB, computeBValues, bGroup } from '../js/analysis/bvalue.js';
import { unrestNormals, unrestScore, unrestLevel, near, quakeGrid, UNREST } from '../js/analysis/volcano-unrest.js';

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
t('volcano unrest', () => {
  const now = Date.UTC(2026, 5, 1), DAY = 86400e3;
  // a busy volcano (about 2 shallow M4+ a year within 30 km since 1973), a quiet one, and one with deep quakes only
  const vols = [{ id: 1, name: 'Busy', lat: 10, lon: 120 }, { id: 2, name: 'Quiet', lat: -20, lon: -70 }, { id: 3, name: 'Deep', lat: 40, lon: 140 }];
  const q = [];
  for (let t = UNREST.FROM; t < now; t += YEAR_MS / 2) q.push({ time: t, lat: 10 + (rnd() - 0.5) * 0.3, lon: 120 + (rnd() - 0.5) * 0.3, depth: 10, mag: 4.5 });
  for (let t = UNREST.FROM; t < now; t += YEAR_MS / 4) q.push({ time: t, lat: 40.05, lon: 140.05, depth: 150, mag: 5 });
  for (let t = UNREST.FROM; t < now; t += YEAR_MS / 200) q.push({ time: t, lat: 11, lon: 120, depth: 20, mag: 4.1 });   // a steady region 110 km away
  q.push({ time: now - 3 * DAY, lat: -20.1, lon: -70.1, depth: 8, mag: 4.2 });                 // the quiet one: one quake now
  q.push({ time: now - 40 * DAY, lat: -20.1, lon: -70.1, depth: 8, mag: 9.9 - 5 }, { time: now - 2 * DAY, lat: -20, lon: -71, depth: 8, mag: 5 });   // outside the window, and 100 km away
  q.sort((a, b) => a.time - b.time);
  const r = unrestNormals(q, vols, now), by = new Map(r.list.map(v => [v[0], v]));
  const busy = by.get(1)[4], quiet = by.get(2)[4], deep = by.get(3)[4];
  assert.ok(r.ratio > 0.8 && r.ratio < 2, 'the catalogue scale is about 1 when recording is steady: ' + r.ratio);
  assert.ok(busy / r.ratio > 0.05 && busy / r.ratio < 0.12, 'about 2 a year is about 0.08 in 14 days: ' + busy / r.ratio);
  assert.ok(quiet / r.ratio < 0.01 && deep / r.ratio < 0.001, 'one old quake makes a small normal; deep ones and ones 100 km away none');
  const g = quakeGrid(q.filter(x => x.time >= now - UNREST.DAYS * DAY && x.time < now));
  assert.equal(near(g, -20, -70, UNREST.R_KM).length, 1, 'one quake within 30 km in the past 14 days');
  assert.equal(near(g, 40, 140, UNREST.R_KM).length, 0, 'deep quakes do not count');
  assert.equal(unrestLevel(unrestScore(1, busy)), 0, 'one quake at the busy volcano is usual');
  assert.ok(unrestLevel(unrestScore(1, quiet)) >= 1, 'one quake at the quiet one is unusual: ' + [quiet, r.ratio, unrestScore(1, quiet)]);
  assert.equal(unrestScore(0, 1), 0);
});
t('b-value', () => {
  const now = Date.UTC(2026, 0, 1), from = now - 19 * YEAR_MS;
  // two places with known b: magnitudes from Gutenberg-Richter (M = 4.65 + exponential), given to 0.1 as USGS does
  const gr = (b, n, lat, lon, depth = 10) => Array.from({ length: n }, () => ({ time: from + rnd() * 18 * YEAR_MS, lat: lat + (rnd() - 0.5) * 0.6, lon: lon + (rnd() - 0.5) * 0.6, depth, mag: Math.round((4.65 - Math.log10(1 - rnd()) / b) * 10) / 10 }));
  const q = [...gr(0.8, 3000, 10, 120), ...gr(1.3, 3000, -30, -70), ...gr(0.5, 3000, 40, 140, 300)];   // the last too deep to count
  const a = akiB(q.slice(0, 3000).map(x => x.mag)); assert.ok(Math.abs(a.b - 0.8) < 0.06, 'Aki-Utsu finds b 0.8: ' + a.b);
  const r = computeBValues(q, now), at = (lat, lon) => r.cells.find(c => Math.abs(c[0] - lat) < 0.6 && Math.abs(c[1] - lon) < 0.6);
  assert.ok(Math.abs(at(10.5, 120.5)[2] - 0.8) < 0.08 && Math.abs(at(-29.5, -69.5)[2] - 1.3) < 0.1, 'each place keeps its own b');
  assert.ok(!at(40.5, 140.5), 'deep quakes are left out');
  assert.ok(r.global > 0.85 && r.global < 1.2, 'the world b lies between: ' + r.global);
  const bs = r.cells.map(c => c[2]);
  assert.equal(bGroup(Math.min(...bs) - 0.01, r), 0); assert.equal(bGroup(Math.max(...bs), r), 2); assert.equal(bGroup((r.low + r.high) / 2, r), 1);
  assert.ok(r.cells.every(c => c[3] >= 50), 'only places with 50+ quakes');
});
t('magnetic spikes', () => {
  const t0 = Date.UTC(2020, 0, 1), MIN = 60e3, n = 3 * 24 * 60;
  // 8 stations with small wiggles; station 0 jumps by 30 nT at minute 600 and again at 700 (one spike), and by 30 nT at
  // minute 3000 during a storm (Kp 6: not counted); station 1 has no data
  const series = MAG_STATIONS.map((_, k) => k === 1 ? null : Array.from({ length: n }, (_, i) => 20000 + Math.sin(i / 50 + k) * 2 + (k === 0 ? (i >= 600 ? 30 : 0) + (i >= 700 ? 30 : 0) + (i >= 3000 ? 30 : 0) : 0)));
  const ex = spikeExcess(series);
  assert.ok(ex[0][630] > 25 && ex[0][630] < 35, 'the jump stands out by about 30 nT: ' + ex[0][630]);
  assert.ok(Number.isNaN(ex[1][630]), 'no data, no reading');
  assert.ok(Math.max(...ex[2].filter(x => !Number.isNaN(x))) < 5, 'quiet stations stay quiet');
  const kpAt = (t) => (t >= t0 + 2900 * MIN ? 6 : 2);
  const ev = spikeEvents(ex, t0, kpAt);
  assert.equal(ev.length, 1, 'two jumps 100 minutes apart are one spike, and a storm one is left out: ' + JSON.stringify(ev));
  assert.equal(ev[0].code, 'NEW'); assert.equal(ev[0].time, t0 + 600 * MIN);
  // carried between calls: the second half of a spike in the next chunk is the same spike
  const state = {}; spikeEvents(ex.map(e => e.slice(0, 650)), t0, kpAt, MAG_STATIONS, undefined, state);
  assert.equal(spikeEvents(ex.map(e => e.slice(650, 1000)), t0 + 650 * MIN, kpAt, MAG_STATIONS, undefined, state).length, 0);
  const st = MAG_STATIONS[0], q = [{ time: ev[0].time + 3600e3, lat: st.lat + 1, lon: st.lon, mag: 5 }, { time: ev[0].time + 3600e3, lat: st.lat + 5, lon: st.lon, mag: 6 }, { time: ev[0].time + 80 * 3600e3, lat: st.lat, lon: st.lon, mag: 5 }];
  const f = followUp(ev[0], st, q, ev[0].time + 100 * 3600e3);
  assert.equal(f.quakes.length, 1, 'only the quake within 200 km and 72 hours'); assert.equal(f.pending, false);
  assert.equal(followUp(ev[0], st, q, ev[0].time + 3600e3).pending, true);
  const yearly = Array.from({ length: 15 }, (_, i) => ({ time: Date.UTC(2006 + i, 5, 1), lat: st.lat, lon: st.lon, mag: 5 }));
  const p = normalChance(st, yearly, Date.UTC(2021, 0, 1));
  assert.ok(Math.abs(p - 72 / 8766) < 0.002, 'one quake a year: any 72 hours hold one about 0.8% of the time: ' + p);
});
console.log(`${ok} checks passed`);
