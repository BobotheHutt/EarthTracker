// Seismic gaps, for the Research view (js/map/seismic-gaps-layer.js): how long since a big quake last reached each
// active place. The "seismic gap" idea (McCann et al. 1979, Nishenko 1991) says a stretch of plate boundary that hasn't
// broken in a long time is "due". Shared by the daily GitHub job (tools/build-history.mjs, which maps it and tests it)
// and the backtest (tools/backtest-seismic-gaps.mjs).
//
// A place is a 1-degree cell with at least 10 M5.5+ quakes no deeper than 70 km within 100 km since 1964 (where the plates
// meet; Cascadia, quiet since its M9 of 1700, is too quiet to be one). A big quake (M7+, no deeper than 70 km, since 1900)
// reaches every place within half its rupture length (about 50 km for M7, 160 km for M8, 500 km for M9) plus 50 km.
// Aftershocks don't restart the clock (not within 2 years of an equal or bigger quake that reached them).
//
// What the USGS catalogue says (tools/backtest-seismic-gaps.mjs: the map frozen at the start of 1975, 1980 ... 2015, M7+
// counted over the next 10 years): places a big quake had last reached 0-10 years before had one again 18% of the time,
// 10-30 years 19%, 30-50 years 16%, 50+ years 13%; places with none since 1900, 4.5%. The longest-quiet places had big
// quakes less often, not more. Against each place's own rate of M5.5+ quakes, places last reached 10-30, 30-50 and 50+
// years before were alike (1.2-1.3 times). The same for M7.5+, for 5 years after, and in 1975-2005 and 2000-2025 alike;
// for M8+ the places quiet 30+ years were 1.6 times their activity against 1.0 for 10-30 years, on few quakes. Kagan and
// Jackson (1991, 1995) found the same when they scored the published gap forecasts.

export const GAPS = {
  BIG: 7, MAX_DEPTH: 70, FROM: 1900,
  MID: 5.5, MID_FROM: 1964, MIN_MID: 10, PLACE_KM: 100,   // what makes a place
  BUF_KM: 50, AFTER_Y: 2,
  H: 10, TEST_FROM: 1975, TEST_STEP: 5,   // the test: the map frozen every 5 years, M7+ in the next 10
  EDGES: [10, 30, 50]                     // years since: groups 0-10, 10-30, 30-50, 50+, and 4 = none since 1900
};
const Y = 365.25 * 86400e3, RAD = Math.PI / 180, ym = (y) => Date.UTC(y, 0, 1);
export const kmBetween = (a1, o1, a2, o2) => {
  const h = Math.sin((a2 - a1) * RAD / 2) ** 2 + Math.cos(a1 * RAD) * Math.cos(a2 * RAD) * Math.sin((o2 - o1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
// half the rupture length in km (rupture length about 10^(0.5 M - 1.8) km: 50 km at M7, 160 at M8, 500 at M9)
export const halfLength = (m) => 10 ** (0.5 * m - 1.8) / 2;
export const reaches = (b, lat, lon, o = GAPS) => kmBetween(lat, lon, b.lat, b.lon) <= halfLength(b.mag) + o.BUF_KM;
const r1 = (m) => Math.round(m * 10) / 10;
const cellKey = (lat, lon) => Math.floor(lat) * 1000 + ((Math.floor(lon) % 360) + 360) % 360;
const cellOf = (k) => { const a = Math.floor(k / 1000), c = k - a * 1000; return [a + 0.5, (c >= 180 ? c - 360 : c) + 0.5]; };

// the big quakes, oldest first, each marked main (false for an aftershock of an equal or bigger one that reached it)
export function bigQuakes(quakes, o = GAPS) {
  const out = quakes.filter(q => r1(q.mag) >= o.BIG && q.depth <= o.MAX_DEPTH && q.time >= ym(o.FROM))
    .map(q => ({ time: q.time, lat: q.lat, lon: q.lon, mag: r1(q.mag) })).sort((a, b) => a.time - b.time);
  for (let i = 0; i < out.length; i++) {
    const b = out[i]; b.main = true;
    for (let j = i - 1; j >= 0 && b.time - out[j].time < o.AFTER_Y * Y; j--) if (out[j].mag >= b.mag && reaches(out[j], b.lat, b.lon, o)) { b.main = false; break; }
  }
  return out;
}

// the places as of `at`: [[lat, lon, count of M5.5+ since 1964 within PLACE_KM]]
export function placesAt(quakes, at, o = GAPS) {
  const mids = quakes.filter(q => q.time >= ym(o.MID_FROM) && q.time < at && q.depth <= o.MAX_DEPTH && r1(q.mag) >= o.MID);
  const grid = new Map();
  for (const q of mids) { const k = cellKey(q.lat, q.lon); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(q); }
  const out = [], dl = Math.ceil(o.PLACE_KM / 111);
  for (const k of new Set([...grid.keys()].flatMap(k => { const [a, c] = cellOf(k), n = []; for (let i = -dl; i <= dl; i++) for (let j = -3; j <= 3; j++) n.push(cellKey(a + i, c + j)); return n; }))) {
    const [lat, lon] = cellOf(k);
    if (Math.abs(lat) > 89) continue;
    const dk = Math.ceil(o.PLACE_KM / (111 * Math.max(0.1, Math.cos(lat * RAD))));
    let c = 0;
    for (let i = -dl; i <= dl; i++) for (let j = -dk; j <= dk; j++) for (const q of grid.get(cellKey(lat + i, lon + j)) || []) if (kmBetween(lat, lon, q.lat, q.lon) <= o.PLACE_KM) c++;
    if (c >= o.MIN_MID) out.push([lat, lon, c]);
  }
  return out;
}

// the last main big quake to reach (lat, lon) before `at`, or null
export function lastBig(bigs, lat, lon, at, o = GAPS) {
  let last = null;
  for (const b of bigs) { if (b.time >= at) break; if (b.main && reaches(b, lat, lon, o)) last = b; }
  return last;
}

export function gapGroup(last, at, o = GAPS) {
  if (!last) return 4;
  const y = (at - last.time) / Y;
  return o.EDGES.findIndex(e => y < e) < 0 ? 3 : o.EDGES.findIndex(e => y < e);
}

// The test: freeze the map at TEST_FROM, +5 ... while 10 years follow before `now`; for each place and group, did a main
// big quake reach it in the next H years? Returns per group {n, hit, expected} (expected from the place's own M5.5+ rate,
// scaled so all groups together expect as many as happened) and the years used.
export function testGaps(quakes, now, o = GAPS, bigs = bigQuakes(quakes, o)) {
  const groups = Array.from({ length: 5 }, () => ({ n: 0, hit: 0, rate: 0 })), years = [];
  for (let T = o.TEST_FROM; ym(T + o.H) <= now; T += o.TEST_STEP) {
    years.push(T);
    const t = ym(T), end = ym(T + o.H);
    for (const [lat, lon, c] of placesAt(quakes, t, o)) {
      let last = null, hit = 0;
      for (const b of bigs) {
        if (b.time >= end) break;
        if (!b.main || !reaches(b, lat, lon, o)) continue;
        if (b.time < t) last = b; else hit = 1;
      }
      const g = groups[gapGroup(last, t, o)];
      g.n++; g.hit += hit; g.rate += c / (T - o.MID_FROM);
    }
  }
  const hits = groups.reduce((a, g) => a + g.hit, 0), rate = groups.reduce((a, g) => a + g.rate, 0);
  return { years, groups: groups.map(g => ({ n: g.n, hit: g.hit, expected: +(rate ? hits * g.rate / rate : 0).toFixed(1) })) };
}

// What the daily job writes: every place now with its last big quake, and the test.
//   cells: [lat, lon, M5.5+ count, last big's time | null, mag, lat, lon, main big quakes that reached it since 1900,
//           the biggest one's mag, time]
export function seismicGaps(quakes, now, o = GAPS) {
  const bigs = bigQuakes(quakes, o);
  const cells = placesAt(quakes, now, o).map(([lat, lon, c]) => {
    const reached = bigs.filter(b => b.main && b.time < now && reaches(b, lat, lon, o)), last = reached[reached.length - 1];
    if (!last) return [lat, lon, c, null, 0, 0, 0, 0, 0, null];
    const top = reached.reduce((a, b) => (b.mag > a.mag ? b : a));
    return [lat, lon, c, last.time, last.mag, +last.lat.toFixed(2), +last.lon.toFixed(2), reached.length, top.mag, top.time];
  });
  return { cells, test: testGaps(quakes, now, o, bigs) };
}
