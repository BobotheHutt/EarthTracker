// Small-to-large ratio (b-value), for the Research view (js/map/bvalue-layer.js). Gutenberg-Richter: each step of one
// magnitude down brings about 10^b times as many quakes; b is about 1 worldwide (ten M5 for every M6). A place with a
// lower b has relatively more big quakes for its small ones.
// Shared by the daily GitHub job (tools/build-history.mjs, which maps it) and the backtest (tools/backtest-bvalue.mjs).
//
// Settings as checked by the backtest on the USGS catalogue: b from 20 years of M4.7+ quakes no deeper than 70 km
// within 150 km (Aki-Utsu maximum likelihood), pulled toward the world's b where there are few quakes. Mapped from
// 1990-2010 and compared with the independent M6+ quakes of 2010-2025: the lowest fifth of places had 1.7 times the M6+
// quakes their own M4.7+ count predicted with one b for the whole world, the highest fifth 0.44 times (1.4-1.8 and
// 0.4-0.45 from 1980-2000 and 1995-2010 too, and for M6.5+); about as good as counting where big ones happened before.
// A b that drops over a few years before a big quake (a published idea, shown on dense local catalogues) did not show:
// too few places had a clear 5-year drop to say much, and those had fewer M6+ in the next 5 years than normal, not more.

export const BVAL = {
  MC: 4.7,          // magnitude counted from (complete in most of the world over these years)
  MAX_DEPTH: 70,    // km
  YEARS: 20,
  R_KM: 150,
  CELL: 1,          // degrees
  N0: 50,           // pull toward the world's b: weight n / (n + N0)
  MIN_N: 50,        // shown where at least this many quakes went in
  MIN_B: 0.5, MAX_B: 1.6,
  BIG: 6
};
const RAD = Math.PI / 180, DM = 0.1;
const km = (a1, o1, a2, o2) => {
  const a = Math.sin((a2 - a1) * RAD / 2) ** 2 + Math.cos(a1 * RAD) * Math.cos(a2 * RAD) * Math.sin((o2 - o1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
};
// Aki-Utsu maximum likelihood with Utsu's correction for magnitudes given to 0.1; mags at or above mc (rounded to 0.1)
export function akiB(mags, mc = BVAL.MC) {
  let n = 0, s = 0;
  for (const m of mags) { const r = Math.round(m * 10) / 10; if (r >= mc - 1e-9) { n++; s += r; } }
  return n ? { b: Math.LOG10E / (s / n - (mc - DM / 2)), n } : null;
}

// quakes: {time, lat, lon, depth, mag}. Returns { global, from, to, low, high, cells: [[lat, lon, b, n]] } for cells with
// MIN_N+; low and high are where the lowest and highest fifths of the mapped places start (the backtest compared fifths:
// the world's b moves as recording improves, 1.03 in 1990-2010 and 1.15 in 2006-2026, so places are compared with each other).
export function computeBValues(quakes, now, o = BVAL) {
  const from = now - o.YEARS * 365.25 * 86400e3;
  const use = quakes.filter(q => q.time >= from && q.time < now && q.depth <= o.MAX_DEPTH && Math.round(q.mag * 10) / 10 >= o.MC - 1e-9);
  const g = akiB(use.map(q => q.mag), o.MC);
  const global = g ? g.b : 1;
  const grid = new Map();
  for (const q of use) { const k = Math.floor(q.lat) * 1000 + ((Math.floor(q.lon) % 360) + 360) % 360; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(q); }
  const cells = [];
  const rows = Math.round(180 / o.CELL), cols = Math.round(360 / o.CELL);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const lat = -90 + (r + 0.5) * o.CELL, lon = -180 + (c + 0.5) * o.CELL;
    const dl = Math.ceil(o.R_KM / 111) + 1, dk = Math.ceil(o.R_KM / (111 * Math.max(0.1, Math.cos(lat * RAD)))) + 1;
    const mags = [];
    for (let a = Math.floor(lat) - dl; a <= Math.floor(lat) + dl; a++) for (let b = -dk; b <= dk; b++) {
      const l = grid.get(a * 1000 + (((Math.floor(lon) + b) % 360) + 360) % 360);
      if (l) for (const q of l) if (km(lat, lon, q.lat, q.lon) <= o.R_KM) mags.push(q.mag);
    }
    if (mags.length < o.MIN_N) continue;
    const e = akiB(mags, o.MC), w = e.n / (e.n + o.N0);
    const b = w * Math.min(o.MAX_B, Math.max(o.MIN_B, e.b)) + (1 - w) * global;
    cells.push([lat, lon, +b.toFixed(3), e.n]);
  }
  const sorted = cells.map(x => x[2]).sort((a, b) => a - b), at = (p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : global;
  return { global: +global.toFixed(3), from, to: now, low: at(0.2), high: at(0.8), cells };
}

// For the card: about how many M5+ for each M6+ at this b, and what the backtest found for places like it
export const perBig = (b) => 10 ** b;
export const bGroup = (b, d) => (b < d.low ? 0 : b > d.high ? 2 : 1);   // lowest fifth, middle, highest fifth
