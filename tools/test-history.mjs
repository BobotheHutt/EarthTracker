// Checks the Historical view's shared code on made-up data: the file format, the dot style, the tiles, and the trend
// (finds a place whose quakes really did speed up, and nothing where they didn't).  node tools/test-history.mjs
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodeQuakes, decodeQuakes, regionOf, dotRadius, dotColorHex, HIST_COLORS, mercPx, encodeHeat, decodeHeat, heatWeight } from '../js/analysis/history-codec.js';
import { magColor } from '../js/util.js';
import { computeTrend, poissonTail, findRecords, YEAR_MS } from '../js/analysis/history.js';
import { drawZoom } from './history-tiles.mjs';
import { joules, magOf, asMany, energyOver } from '../js/analysis/energy.js';
import { bodies, tidePull, tidePhase, schuster, mainshocks, nextPhase, phaseName, testTides } from '../js/analysis/earth-tides.js';
import { ACCEL, curvature, benioff, placesAt as accelPlaces, grid as accelGrid, counted as accelCounted, cGroup, accelerationMap } from '../js/analysis/acceleration.js';
import { GAPS, halfLength, bigQuakes, placesAt, gapGroup, seismicGaps } from '../js/analysis/seismic-gaps.js';
import { MAG_STATIONS, spikeExcess, spikeEvents, followUp, normalChance } from '../js/analysis/mag-spikes.js';
import { akiB, computeBValues, bGroup } from '../js/analysis/bvalue.js';
import { unrestNormals, unrestScore, unrestLevel, near, quakeGrid, UNREST } from '../js/analysis/volcano-unrest.js';
import { OAF, oafRegion, completeAt, compactForecast, outcome, scoreForecasts, versionContent, oafVersions } from '../js/analysis/aftershock-forecast.js';
import { AREA, boxOf, inBox, select, fmd, depthHist, omoriFit, omoriRates, afterDays, toCsv, toGeoJson, planUsgs } from '../js/analysis/area-tools.js';
import { ULF, bandPower, nightValue, nightWindow, scoreNights, testStation, nearQuakes } from '../js/analysis/ulf.js';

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
t('energy over time', () => {
  assert.ok(Math.abs(joules(8) / joules(7) - 31.62) < 0.01 && Math.abs(asMany(joules(9), 7) - 1000) < 1e-6, 'one step 32 times, two 1,000');
  assert.ok(Math.abs(magOf(joules(7.3)) - 7.3) < 1e-9 && Math.abs(magOf(2 * joules(7)) - 7.2) < 0.01, 'two M7s are like one M7.2');
  const q = [[1960, 0, 0, 9.5], [1960, 1, 1, 5.0], [1999, 0, 0, 7], [1999, 0, 0, 7], [2011, 40, 140, 9.1], [1899, 0, 0, 8], [2025, 0, 0, 4.9]];
  const d = { n: q.length, time: q.map(x => Date.UTC(x[0], 5, 1)), lat: q.map(x => x[1]), lon: q.map(x => x[2]), mag: q.map(x => x[3]) };
  const r = energyOver(d, () => true, Date.UTC(2026, 0, 1));
  assert.equal(r.n, 5, 'before 1900 and below M5 left out'); assert.equal(r.years.length, 127);
  assert.ok(Math.abs(r.total - (joules(9.5) + joules(5) + 2 * joules(7) + joules(9.1))) < 1e6);
  assert.equal(r.counts[99], 2); assert.ok(Math.abs(r.years[99] - 2 * joules(7)) < 1);
  assert.deepEqual(r.top.map(x => x.mag), [9.5, 9.1, 7, 7, 5]);
  assert.ok(Math.abs(r.top[0].share - joules(9.5) / r.total) < 1e-12 && r.top[0].share > 0.79);
  assert.ok(r.bands[3] > 0.99 && Math.abs(r.bands.reduce((a, x) => a + x, 0) - 1) < 1e-9);
  const japan = energyOver(d, (lat, lon) => lat > 30 && lon > 130, Date.UTC(2026, 0, 1));
  assert.equal(japan.n, 1); assert.equal(japan.top[0].share, 1);
});
t('tides and full moons', () => {
  const H = 3600e3, near = (a, b, d) => Math.abs(((a - b + 540) % 360) - 180) <= d;
  // known moments: full moon 25 Jan 2024 17:54 UTC, new moon 11 Jan 2024 11:57, total eclipse 8 Apr 2024 18:17 (both over 7.6N 94.7W)
  assert.ok(near(bodies(Date.UTC(2024, 0, 25, 17, 54)).elongation, 180, 1) && near(bodies(Date.UTC(2024, 0, 11, 11, 57)).elongation, 0, 1));
  const ec = bodies(Date.UTC(2024, 3, 8, 18, 17));
  assert.ok(Math.abs(ec.moon.at[0] - 7.6) < 1 && near(ec.moon.at[1], -94.7, 1.5) && Math.abs(ec.sun.at[0] - 7.6) < 0.5 && near(ec.sun.at[1], -94.7, 1));
  assert.ok(Math.abs(nextPhase(Date.UTC(2024, 0, 20), 180) - Date.UTC(2024, 0, 25, 17, 54)) < H, 'next full moon within an hour');
  assert.equal(phaseName(180), 'Full moon'); assert.equal(phaseName(100), 'First quarter'); assert.equal(phaseName(350), 'New moon');
  // the pull: highest under the Moon and opposite it, lowest 90 degrees away; a full-moon spring tide beats a quarter-moon neap
  const b = bodies(Date.UTC(2024, 0, 25, 17, 54)), [la, lo] = b.moon.at;
  assert.ok(tidePull(la, lo, b) > 1 && tidePull(-la, lo + 180, b) > 1 && tidePull(0, lo + 90, b) < -0.4);
  const q = bodies(Date.UTC(2024, 1, 2, 23, 18)), spring = tidePull(la, lo, b), neap = tidePull(...q.moon.at, q);
  assert.ok(spring > neap + 0.3, `spring ${spring} vs neap ${neap}`);
  // the phase: 0 at high tide, rising before it, falling after; about 12.4 hours apart on the equator
  const t0 = Date.UTC(2024, 0, 25, 17, 54), at = tidePhase(la, lo, t0), before = tidePhase(la, lo, t0 - 2 * H), after = tidePhase(la, lo, t0 + 2 * H);
  assert.ok(Math.abs(at.phase) < 20 && before.phase < -20 && after.phase > 20, JSON.stringify([at, before, after]));
  // Schuster: evenly spread phases are no surprise; all at one phase is
  assert.ok(schuster(Array.from({ length: 360 }, (_, i) => i)).p > 0.9);
  const lined = schuster(Array.from({ length: 100 }, (_, i) => 40 + (i % 10)));
  assert.ok(lined.p < 1e-10 && Math.abs(lined.mean - 44.5) < 1);
  // mainshocks: an M6 and its aftershocks within days and km are one; a quake far away stays
  const base = Date.UTC(2020, 0, 1), D = 86400e3;
  const ms = mainshocks([{ time: base, lat: 0, lon: 0, depth: 10, mag: 6 }, { time: base + D, lat: 0.1, lon: 0, depth: 10, mag: 5.2 }, { time: base - D, lat: 0, lon: 0.1, depth: 10, mag: 5 },
    { time: base + D, lat: 30, lon: 30, depth: 10, mag: 5 }, { time: base + 600 * D, lat: 0, lon: 0, depth: 10, mag: 5.1 }]);
  assert.deepEqual(ms.map(x => x.mag), [6, 5, 5.1], 'foreshock and aftershock left out; the far one and the one 600 days later (past the M6 500-day window) stay');
  const tt = testTides(Array.from({ length: 400 }, (_, i) => ({ time: base + i * 2.3 * D, lat: (i * 37) % 120 - 60, lon: (i * 71) % 360 - 180, depth: 10, mag: 5 })), Date.UTC(2026, 0, 1));
  assert.equal(tt.moon.n, 400); assert.equal(tt.moon.bins.reduce((a, x) => a + x, 0), 400); assert.equal(tt.tide.bins.length, 12);
});
t('accelerating energy', () => {
  const Y = 365.25 * 86400e3, from = Date.UTC(2010, 0, 1), to = Date.UTC(2025, 0, 1);
  assert.ok(Math.abs(benioff(6) / benioff(5) - 10 ** 0.75) < 1e-9, 'one magnitude up: 10^0.75 times the Benioff strain');
  // steady: one M5 a month; speeding up: gaps shrinking toward the end; slowing: a burst at the start
  const steady = Array.from({ length: 180 }, (_, i) => ({ time: from + i * Y / 12, mag: 5 }));
  const speeding = Array.from({ length: 60 }, (_, i) => ({ time: to - 15 * Y * (1 - i / 60) ** 3 - 1, mag: 5 }));
  const slowing = Array.from({ length: 60 }, (_, i) => ({ time: from + 15 * Y * (i / 60) ** 3, mag: 5 }));
  const cs = curvature(steady, from, to), ca = curvature(speeding.sort((a, b) => a.time - b.time), from, to), cd = curvature(slowing, from, to);
  assert.ok(cs.c > 0.9, 'steady is a straight line: ' + cs.c);
  assert.ok(ca.c < 0.5 && ca.m < 1 && ca.curve[1] < 0, 'speeding up fits the curve: ' + JSON.stringify(ca));
  assert.equal(cd.c, 1, 'slowing down is not speeding up');
  assert.equal(cGroup(0.4), 0); assert.equal(cGroup(0.69), 1); assert.equal(cGroup(0.7), 2); assert.equal(cGroup(1), 3);
  // places: a cluster of 30 quakes at (10.5, 20.5), 15 at (-30.5, 100.5) (too few)
  const q = [];
  for (let i = 0; i < 30; i++) q.push({ time: to - (i + 1) * Y / 3, lat: 10.5, lon: 20.5, depth: 10, mag: 5.2 });
  for (let i = 0; i < 15; i++) q.push({ time: to - (i + 1) * Y / 3, lat: -30.5, lon: 100.5, depth: 10, mag: 5.2 });
  q.push({ time: to - Y, lat: 10.5, lon: 20.5, depth: 300, mag: 6 }, { time: to - Y, lat: 10.5, lon: 20.5, depth: 10, mag: 4.9 });
  const pl = accelPlaces(accelGrid(accelCounted(q)), to);
  assert.ok(pl.length > 0 && pl.every(p => Math.abs(p[0] - 10.5) <= 2 && p[4] === 30), 'only around the cluster, deep and small ones not counted: ' + JSON.stringify(pl.slice(0, 3)));
  assert.ok(pl.some(p => p[0] === 10.5 && p[1] === 20.5) && !pl.some(p => p[0] === 10.5 && p[1] === 24.5), 'reaches about 200 km');
  const m = accelerationMap(q, to);
  assert.ok(Array.isArray(m.test.groups) && m.test.groups.length === 4 && m.test.before.n === 0);
});
t('seismic gaps', () => {
  const Y = 365.25 * 86400e3, at = (y) => Date.UTC(y, 0, 1);
  assert.ok(Math.abs(halfLength(7) - 25) < 1 && Math.abs(halfLength(9) - 250) < 5, 'rupture lengths: about 50 km at M7, 500 at M9');
  // a belt along the equator from 140E to 150E, 12 M5.5+ quakes a degree since 1964; one far off place with 3 (not a place)
  const q = [];
  for (let lon = 140; lon < 150; lon++) for (let i = 0; i < 12; i++) q.push({ time: at(1965 + i * 4), lat: 0.5, lon: lon + 0.5, depth: 20, mag: 5.6 });
  for (let i = 0; i < 3; i++) q.push({ time: at(1970 + i), lat: 40.5, lon: -30.5, depth: 10, mag: 5.6 });
  q.push({ time: at(1950), lat: 0.5, lon: 141.5, depth: 20, mag: 7.5 });                    // reaches about 140-143E
  q.push({ time: at(1950) + 30 * 86400e3, lat: 0.5, lon: 141.6, depth: 20, mag: 7.2 });     // its aftershock
  q.push({ time: at(2015), lat: 0.5, lon: 148.5, depth: 20, mag: 7.0 });                    // reaches 147-149E
  q.push({ time: at(2015), lat: 0.5, lon: 145.5, depth: 300, mag: 7.8 });                   // too deep to count
  q.sort((a, b) => a.time - b.time);
  const bigs = bigQuakes(q);
  assert.deepEqual(bigs.map(b => b.main), [true, false, true], 'the aftershock is not a main quake; the deep one is left out');
  const pl = placesAt(q, at(2026));
  assert.ok(pl.every(([lat, lon]) => lat === 0.5 && lon > 138 && lon < 152), 'only the belt makes places: ' + JSON.stringify(pl.map(p => p.slice(0, 2))));
  assert.ok(pl.some(([, lon]) => lon === 141.5) && pl.some(([, lon]) => lon === 148.5));
  const g = seismicGaps(q, at(2026)), cell = (lon) => g.cells.find(c => c[1] === lon);
  assert.equal(cell(141.5)[3], at(1950), 'reached by the 1950 quake, not its aftershock');
  assert.equal(cell(141.5)[8], 7.5); assert.equal(cell(148.5)[4], 7.0);
  assert.equal(cell(145.5)[3], null, 'between the two: none since 1900 (the deep one does not count)');
  assert.equal(gapGroup({ time: at(2020) }, at(2026)), 0); assert.equal(gapGroup({ time: at(2015) }, at(2026)), 1); assert.equal(gapGroup({ time: at(1950) }, at(2026)), 3); assert.equal(gapGroup(null, at(2026)), 4);
  assert.equal(gapGroup({ time: at(2026) - 10 * Y - 1 }, at(2026)), 1);
  assert.deepEqual(g.test.years, [1975, 1980, 1985, 1990, 1995, 2000, 2005, 2010, 2015]);
  const hits = g.test.groups.reduce((a, x) => a + x.hit, 0), exp = g.test.groups.reduce((a, x) => a + x.expected, 0);
  assert.ok(hits > 0 && Math.abs(hits - exp) < 0.5, 'expected adds up to what happened');
  assert.equal(g.test.groups[3].hit, 0, 'the 1950 places got no M7+ afterwards');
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
t('aftershock forecasts', () => {
  const t0 = Date.UTC(2025, 0, 1), D = 864e5, ev = { id: 'x1', time: t0, mag: 5.5, lat: 40, lon: -120 };
  const bins = (ps) => ps.map(([m, p]) => ({ magnitude: m, probability: p, p95minimum: 0, p95maximum: 3 }));
  const fc = { creationTime: t0 + 600e3, model: { name: 'Reasenberg-Jones (1989, 1994) aftershock model (Bayesian Combination)', parameters: { p: 1, Mcat: 3.5, regionType: 'circle', regionCenterLat: 40, regionCenterLon: -120, regionRadius: 10 } },
    forecast: [{ timeStart: t0 + 600e3, timeEnd: t0 + D, label: '1 Day', bins: bins([[3, 0.9], [4, 0.3], [5, 0.05]]) },
      { timeStart: t0 + 600e3, timeEnd: t0 + 7 * D, label: '1 Week', bins: bins([[3, 0.95], [4, 0.4], [5, 0.08]]) }] };
  // old versions carry the forecast inline, newer ones as a link; the oldest comes first
  const geo = { properties: { products: { oaf: [{ updateTime: 2, contents: { 'forecast.json': { url: 'u' } } }, { updateTime: 1, contents: { '': { bytes: JSON.stringify(fc) } } }] } } };
  const v = oafVersions(geo); assert.equal(v[0].updateTime, 1); assert.equal(versionContent(v[0]).fc.model.parameters.Mcat, 3.5); assert.equal(versionContent(v[1]).url, 'u');
  const f = compactForecast(fc, ev);
  assert.equal(f.model, 'RJ'); assert.equal(completeAt(fc), 3.5); assert.deepEqual(f.region, { lat: 40, lon: -120, r: 10, given: true });
  assert.equal(oafRegion({ model: { parameters: { magMain: 7.1 } } }, ev).r, 56, 'no circle given: the rupture length');
  assert.equal(oafRegion({ model: { parameters: {} } }, { ...ev, mag: 4 }).r, 10, 'at least 10 km');
  // an M4.2 inside the circle on day 3, an M4.6 15 km away on day 0 (outside), an M3.9 inside on day 0 (rounds to 3.9)
  const q = [[t0 + 3 * D, 4.2, 40.02, -120], [t0 + 3600e3, 4.6, 40.135, -120], [t0 + 3600e3, 3.94, 40, -120.01]];
  assert.equal(outcome(f, q, t0 + 2 * D).every(c => c === null), true, 'nothing is scored until 3 days after a window ends');
  const c = outcome(f, q, t0 + 11 * D);
  assert.deepEqual(c, [[null, 0, 0], [null, 1, 0]], "M3 is below the catalogue's completeness (3.5), so not scored");
  const s = scoreForecasts([{ f, counts: c }]);
  assert.equal(s.n, 4); assert.equal(s.hit, 1); assert.ok(Math.abs(s.said - 0.8) < 0.051, 'said 0.3 + 0.05 + 0.4 + 0.08');
  assert.equal(s.groups[2].n, 0); assert.equal(s.groups[3].n, 2); assert.equal(s.groups[3].hit, 1);
  assert.equal(s.range.n, 4); assert.equal(s.range.inside, 4);
  assert.equal(OAF.WINDOWS.length, 4);
});
t('ULF signals', () => {
  // 4 hours of 1-second data: a 0.01 Hz wobble of amplitude 2 nT in H and 1 nT in Z, plus a slow drift and a 0.1 Hz one
  const n = 14400, wave = (amp, f) => Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * f * i));
  const H = wave(2, 0.01).map((v, i) => v + 20000 + i * 0.001 + wave(3, 0.1)[i]), Z = wave(1, 0.01).map((v, i) => v + 40000);
  const v = nightValue(H, Z);
  assert.ok(Math.abs(v.zh - 0.25) < 0.02, 'Z/H power is the amplitude ratio squared: ' + v.zh);
  assert.ok(bandPower(wave(1, 0.05)).power < 1e-3 * bandPower(wave(1, 0.01)).power, 'outside the band hardly counts');
  const gappy = Z.map((x, i) => (i % 20 === 0 ? null : x));
  assert.equal(bandPower(gappy), null, 'segments missing 5% of their seconds are left out');
  const fewGaps = Z.map((x, i) => (i % 200 === 0 ? null : x));
  assert.ok(Math.abs(bandPower(fewGaps).power / bandPower(Z).power - 1) < 0.05, 'a few missing seconds are filled in');
  const [a, b] = nightWindow(150, Date.UTC(2024, 0, 10));
  assert.equal(a, Date.UTC(2024, 0, 9, 14)); assert.equal(b - a, 4 * 3600e3, 'local midnight at 150E is 14:00 UTC the day before');
  // 60 quiet nights around Z/H 0.1, then a night at 0.3 (anomalous) and a storm night at 0.5 (left out)
  const D = 864e5, d0 = Date.UTC(2020, 0, 1);
  const nights = Array.from({ length: 60 }, (_, i) => ({ day: d0 + i * D, zh: 0.1 * (1 + 0.05 * Math.sin(i)), kp: 2 }));
  nights.push({ day: d0 + 60 * D, zh: 0.3, kp: 2 }, { day: d0 + 61 * D, zh: 0.5, kp: 6 });
  const sc = scoreNights(nights);
  assert.equal(sc.filter(x => x.anomaly).length, 1, 'one anomalous night'); assert.ok(sc[60].anomaly && !sc[61].anomaly);
  assert.equal(sc[5].score, null, 'too little baseline to score');
  const st = { lat: 13.5, lon: 144.8 };
  const q = nearQuakes(st, [{ time: d0 + 70 * D, lat: 13.6, lon: 144.9, depth: 10, mag: 5.5 }, { time: d0 + 70 * D, lat: 20, lon: 144.9, depth: 10, mag: 7 }, { time: d0 + 70 * D, lat: 13.6, lon: 144.9, depth: 200, mag: 6 }]);
  assert.equal(q.length, 1, 'only the shallow M5+ within 150 km');
  const t2 = testStation(sc, q, d0 + 200 * D);
  assert.equal(t2.anomalies, 1); assert.equal(t2.followed, 1, 'the quake came 10 days after the anomalous night');
  assert.equal(t2.quakes, 1); assert.equal(t2.warned, 1);
  assert.equal(ULF.STATIONS.length, 3);
});
await (async () => {
  // boxes, also across the date line
  const pac = boxOf(-10, 10, 170, 190);
  assert.equal(pac.w, 170); assert.equal(pac.span, 20);
  assert.ok(inBox(pac, 0, -175) && inBox(pac, 0, 175) && !inBox(pac, 0, 160) && !inBox(pac, 20, 175));
  assert.ok(inBox(boxOf(-90, 90, -200, 400), 0, 0), 'the world');
  // select with filters, from columns
  const col = (rows) => ({ n: rows.length, time: rows.map(r => r.time), lat: rows.map(r => r.lat), lon: rows.map(r => r.lon), depth: rows.map(r => r.depth), mag: rows.map(r => r.mag) });
  const A = col([{ time: 3, lat: 0, lon: 179, depth: 10, mag: 4.04 }, { time: 1, lat: 0, lon: -179, depth: 300, mag: 5 }, { time: 2, lat: 0, lon: 0, depth: 10, mag: 6 }]);
  const sel = select([A, null], pac, { minDepth: 0, maxDepth: 100 });
  assert.deepEqual(sel.map(r => r.time), [3], 'depth filter'); assert.equal(sel[0].mag, 4, 'sizes to 0.1');
  assert.deepEqual(select([A], pac).map(r => r.time), [1, 3], 'sorted by time, across the date line');
  // Gutenberg-Richter: 20,000 sizes with b = 1 above 3.0 (and fewer below, as an incomplete catalogue)
  seed = 11;
  const mags = Array.from({ length: 20000 }, () => 2.95 - Math.log10(rnd())).map(m => Math.round(m * 10) / 10);
  for (let i = 0; i < 3000; i++) mags.push(+(2 + rnd() * 0.9).toFixed(1));
  const g = fmd(mags);
  assert.ok(Math.abs(g.mc - 3.2) < 0.15, 'Mc near 3.0 (+0.2): ' + g.mc);
  assert.ok(Math.abs(g.b - 1) < 0.05, 'b near 1: ' + g.b); assert.ok(g.sb > 0 && g.sb < 0.03);
  assert.equal(g.bins[0].cum, mags.length, 'the first bin counts everything');
  // depth histogram
  const h = depthHist([{ depth: 5 }, { depth: 15 }, { depth: 15.5 }, { depth: NaN }], 10);
  assert.deepEqual(h.map(b => b.n), [1, 2]);
  // Omori: simulate p = 1.1, c = 0.05 days and fit it back
  seed = 5;
  const p = 1.1, c = 0.05, S = 0.01, T = 100, F = (x) => (x + c) ** (1 - p);
  const days = Array.from({ length: 3000 }, () => { const u = rnd(); return (F(S) + u * (F(T) - F(S))) ** (1 / (1 - p)) - c; });
  const fit = omoriFit(days, S, T);
  assert.ok(Math.abs(fit.p - 1.1) < 0.06, 'p back: ' + fit.p); assert.ok(fit.c > 0.02 && fit.c < 0.1, 'c back: ' + fit.c);
  assert.equal(omoriFit(days.slice(0, 5), S, T), null, 'too few');
  const rates = omoriRates(days, S, T);
  assert.equal(rates.reduce((x, r) => x + r.n, 0), days.length, 'every aftershock in a bin');
  assert.ok(rates[0].rate > 100 * rates[rates.length - 1].rate, 'falling');
  const main = { time: 0, mag: 7 };
  assert.deepEqual(afterDays([main, { time: 864e5 }, { time: 864e5 * 5 }], main, 2), [1]);
  // downloads
  const rows = [{ time: Date.UTC(2020, 0, 1), lat: 1, lon: 2, depth: 10, mag: 5, place: 'near "here", there', id: 'us1' }, { time: Date.UTC(2020, 0, 2), lat: 1, lon: 2, depth: NaN, mag: 4 }];
  const csv = toCsv(rows).trim().split('\n');
  assert.equal(csv[0], 'time,latitude,longitude,depth_km,mag,magType,place,id');
  assert.equal(csv[1], '2020-01-01T00:00:00.000Z,1.0000,2.0000,10.0,5.0,,"near ""here"", there",us1');
  assert.equal(csv[2], '2020-01-02T00:00:00.000Z,1.0000,2.0000,,4.0,,,');
  const gj = JSON.parse(toGeoJson(rows));
  assert.equal(gj.features.length, 2); assert.deepEqual(gj.features[1].geometry.coordinates, [2, 1, null]);
  // USGS requests: split at the date line, then in time until each holds at most 20,000
  const calls = [];
  const count = async (q) => { calls.push(q); return Math.round((Date.parse(q.endtime) - Date.parse(q.starttime)) / 864e5 * (q.minlongitude > 0 ? 100 : 10)); };
  const plan = await planUsgs(pac, Date.UTC(2020, 0, 1), Date.UTC(2020, 12, 1), 2.5, count);
  assert.ok(plan.every(q => count.length && (Date.parse(q.endtime) - Date.parse(q.starttime)) / 864e5 * (q.minlongitude > 0 ? 100 : 10) <= AREA.USGS_LIMIT + 100));
  assert.ok(plan.some(q => q.minlongitude === 170 && q.maxlongitude === 180) && plan.some(q => q.minlongitude === -180 && q.maxlongitude === -170));
  assert.ok(plan.filter(q => q.minlongitude === 170).length >= 2, 'the busy half was split in time');
  assert.deepEqual(await planUsgs(pac, Date.UTC(2000, 0, 1), Date.UTC(2020, 0, 1), 1, count), { tooMany: 730500 }, 'too many: stop at once');
  ok++; console.log('ok Analyze an area (checks)');
})();
console.log(`${ok} checks passed`);
