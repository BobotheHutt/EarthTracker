// Historical seismicity: is an area more active lately than it has been over the long run?
// Plain functions with no DOM and no imports, so they run in the daily GitHub job, the backtest and the tests.
//
// The aim is a trend: places where independent earthquakes have recently been coming faster (or bigger) than that place's
// own long-run normal. Four problems with simply adding up quakes, and what is done about each:
//   1. Recording improved. Before 1918 only about M7.5+ was recorded worldwide; M5+ only from about 1976. Each quake is
//      counted only if it is at or above what was complete in its era (ERA_MC), and every count is turned into the same
//      unit, "M5 quakes a year", with the Gutenberg-Richter law (10 times fewer quakes per magnitude unit). A place is never
//      busier just because it is recorded better now.
//   2. Aftershocks. An M9 is followed by thousands of M5-7 aftershocks: those are the big quake decaying, not something
//      building. Only "records" count: quakes not triggered by an earlier quake, or bigger than everything in the chain that
//      triggered them (so a foreshock and the bigger mainshock after it both count, its aftershocks don't). Triggering is
//      the same nearest-neighbour link as the sequences (sequences.js), with a location error suited to a global catalogue.
//   3. Depth. Shallow (0-70 km), intermediate (70-300) and deep (300+) quakes happen in different parts of a plate, and each
//      has its own normal, so each depth band is compared only with itself.
//   4. Location error. Old locations can be tens of km off, so each quake is spread over a few cells (a Gaussian), wider
//      for old quakes and for big ones (whose rupture is long).
// Then, for each 1-degree cell and depth band:
//      long-run rate   all records up to now, in M5-a-year units (the maximum-likelihood combination of the eras)
//      recent rate     the same records weighted by age (half-weight every TAU_Y x ln 2 years) and by size: a quake of
//                      magnitude M counts 10^(S x (M - Mc)) times, rescaled so that an ordinary mix of sizes gives the
//                      same rate (S = 0 counts quakes, S near 1 is close to adding up energy)
// and the trend is recent rate / long-run rate. TAU_Y, S and the spreading are chosen by the backtest
// (tools/backtest-history.mjs): the settings that best predict where next year's independent M5+ quakes happen.

export const HIST = {
  CELL: 1,                 // degrees
  BANDS: [70, 300],        // depth band edges, km: 0-70, 70-300, 300+
  B: 1.0,                  // Gutenberg-Richter b-value
  REF_M: 5,                // rates are in M5-and-up a year
  // link (as SEQ in sequences.js, with a global catalogue's location error)
  DF: 1.6, LOG_ETA0: -5, R_MIN_KM: 10, T_MIN_S: 1,
  BIG_PARENT_M: 7,         // parents this big are checked against every later quake; smaller ones only nearby
  // spreading (km): the larger of SIGMA_KM, the era's location error and a quarter of the rupture length
  SIGMA_KM: 25,
  // magnitude complete worldwide, by era start year (ISC-GEM: Di Giacomo et al. 2018; ComCat afterwards). Checked against
  // the catalogue by tools/backtest-history.mjs: M4.5+ a year rises from about 2,800 (1995) to 5,000 (2020) as recording
  // improves, while M5+ stays about level, so M5 is the floor from 1976 on.
  ERA_MC: [[1900, 7.5], [1918, 6.3], [1964, 5.5], [1976, 5.0]],
  ERA_LOC_KM: [[1900, 50], [1964, 20], [1976, 10]],
  TAU_Y: 5, S: 0.5,        // defaults; the backtest picks the real values
};

export const YEAR_MS = 365.25 * 86400e3;
export const yearOf = (ms) => 1970 + ms / YEAR_MS;
const RAD = Math.PI / 180;
const COLS = Math.round(360 / HIST.CELL), ROWS = Math.round(180 / HIST.CELL);
export const NCELL = COLS * ROWS, NBAND = HIST.BANDS.length + 1;

const eraOf = (table, y) => { let v = table[0][1]; for (const [from, x] of table) if (y >= from) v = x; return v; };
export const eraMc = (y) => eraOf(HIST.ERA_MC, y);
export const eraLocKm = (y) => eraOf(HIST.ERA_LOC_KM, y);
export const bandOf = (depth) => { let b = 0; for (const e of HIST.BANDS) if (depth >= e) b++; return b; };
export const ruptureKm = (m) => 10 ** (-2.44 + 0.59 * m);   // Wells & Coppersmith 1994, all slip types
const maxLinkKm = (m) => 20 + 2 * ruptureKm(m);

function km(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Which quakes are records (see 2 above). quakes must be sorted by time. Returns a Uint8Array: 1 = record.
// Each quake's parent is the earlier quake with the smallest eta = years x km^DF x 10^(-B x parent magnitude), if below
// 10^LOG_ETA0, among quakes at or above their era's complete magnitude. Small parents can only reach about 100 km and two years (for an M6.9 with a 10 km location error), so they
// are looked up in a 1-degree index; parents of BIG_PARENT_M and up are checked against everything.
export function findRecords(quakes, opts = {}) {
  const o = { ...HIST, ...opts };
  const n = quakes.length, parent = new Int32Array(n).fill(-1), chainMax = new Float32Array(n), rec = new Uint8Array(n);
  const eta0 = 10 ** o.LOG_ETA0, rMinDf = o.R_MIN_KM ** o.DF;
  // small parents by magnitude class (below 5, 5-6, 6-BIG_PARENT_M): a class can't reach further back than its largest can
  const CLASS_TOP = [5, 6, o.BIG_PARENT_M], reachY = CLASS_TOP.map(m => eta0 * 10 ** (o.B * m) / rMinDf);
  const classOf = (m) => (m < 5 ? 0 : m < 6 ? 1 : 2);
  const index = new Map();
  let big = [];
  const prod = new Float64Array(n), lat = new Float64Array(n);
  for (let i = 0; i < n; i++) { prod[i] = 10 ** (-o.B * quakes[i].mag); lat[i] = quakes[i].lat; }
  const yearS = YEAR_MS / 1000;
  const key = (r, c, k) => (r * 400 + ((c % 360) + 360) % 360) * 4 + k;
  for (let j = 0; j < n; j++) {
    const qj = quakes[j], tj = qj.time;
    let best = eta0, bi = -1;
    const consider = (i) => {
      const qi = quakes[i];
      const dt = Math.max(o.T_MIN_S, (tj - qi.time) / 1000) / yearS * prod[i];
      if (dt * rMinDf >= best) return;
      const dLat = 111.19 * Math.abs(qj.lat - lat[i]);
      if (dLat > o.R_MIN_KM && dt * dLat ** o.DF >= best) return;
      const r = km(qi.lat, qi.lon, qj.lat, qj.lon);
      if (r > maxLinkKm(qi.mag)) return;
      const e = dt * Math.max(o.R_MIN_KM, r) ** o.DF;
      if (e < best) { best = e; bi = i; }
    };
    for (const i of big) consider(i);
    const r0 = Math.floor(qj.lat), c0 = Math.floor(qj.lon);
    const dc = Math.min(180, Math.ceil(1 / Math.max(0.05, Math.cos(Math.min(89, Math.abs(qj.lat) + 1) * RAD))));
    for (let cls = 0; cls < 3; cls++) for (let dr = -1; dr <= 1; dr++) for (let d = -dc; d <= dc; d++) {
      const list = index.get(key(r0 + dr, c0 + d, cls)); if (!list) continue;
      for (let k = list.length - 1; k >= 0; k--) {
        const i = list[k];
        if ((tj - quakes[i].time) / YEAR_MS > reachY[cls]) break;
        consider(i);
      }
    }
    parent[j] = bi;
    chainMax[j] = bi < 0 ? qj.mag : Math.max(chainMax[bi], qj.mag);
    rec[j] = bi < 0 || qj.mag > chainMax[bi] ? 1 : 0;
    // only quakes at or above their era's complete magnitude can be parents. With the Gutenberg-Richter law the number of
    // such parents times each one's reach (10^magnitude) is the same in every era, so the chance of a chance link (and so
    // the share of quakes that count) doesn't depend on how well the era was recorded.
    if (qj.mag < eraMc(yearOf(tj)) - 1e-9) { /* not a parent */ }
    else if (qj.mag >= o.BIG_PARENT_M) big.push(j);
    else { const kk = key(r0, c0, classOf(qj.mag)); let l = index.get(kk); if (!l) index.set(kk, l = []); l.push(j); }
    // drop small parents that can no longer reach anything (keeps the index lists short)
    if ((j & 0xffff) === 0) for (const [kk, l] of index) { const ry = reachY[kk % 4]; let s = 0; while (s < l.length && (tj - quakes[l[s]].time) / YEAR_MS > ry) s++; if (s === l.length) index.delete(kk); else if (s) index.set(kk, l.slice(s)); }
    if ((j & 0xfff) === 0) big = big.filter(i => (tj - quakes[i].time) / YEAR_MS <= eta0 / prod[i] / rMinDf);
  }
  return rec;
}

export const cellOf = (lat, lon) => Math.min(ROWS - 1, Math.max(0, Math.floor((lat + 90) / HIST.CELL))) * COLS + (Math.floor((((lon + 180) % 360) + 360) % 360 / HIST.CELL) % COLS);
export const cellCentre = (c) => [-90 + (Math.floor(c / COLS) + 0.5) * HIST.CELL, -180 + (c % COLS + 0.5) * HIST.CELL];

// How a quake is spread over cells: [cell, share] pairs (shares add to 1), Gaussian with the quake's spreading width.
export function spread(lat, lon, sigmaKm) {
  const reach = 2.5 * sigmaKm, dr = Math.ceil(reach / 111.19 / HIST.CELL);
  const r0 = Math.floor((lat + 90) / HIST.CELL), c0 = Math.floor((((lon + 180) % 360) + 360) % 360 / HIST.CELL);
  const out = []; let sum = 0;
  for (let r = Math.max(0, r0 - dr); r <= Math.min(ROWS - 1, r0 + dr); r++) {
    const clat = -90 + (r + 0.5) * HIST.CELL, cosl = Math.max(0.02, Math.cos(clat * RAD));
    const dc = Math.min(COLS / 2, Math.ceil(reach / (111.19 * cosl) / HIST.CELL));
    for (let d = -dc; d <= dc; d++) {
      const c = ((c0 + d) % COLS + COLS) % COLS, clon = -180 + (c + 0.5) * HIST.CELL;
      const dist = km(lat, lon, clat, clon);
      if (dist > reach) continue;
      const w = Math.exp(-0.5 * (dist / sigmaKm) ** 2) * cosl;   // x cell area
      out.push(r * COLS + c, w); sum += w;
    }
  }
  if (!sum) return [cellOf(lat, lon), 1];
  for (let k = 1; k < out.length; k += 2) out[k] /= sum;
  return out;
}

export const sigmaFor = (q, base = HIST.SIGMA_KM) => Math.max(base, eraLocKm(yearOf(q.time)), ruptureKm(q.mag) / 4);

// How much a record counts, if it counts at all (at or above its era's complete magnitude): 10^(S (M - Mc)) x (B - S) / B,
// so bigger quakes count more, rescaled so the average over Gutenberg-Richter sizes is 1 (S must stay below B). Rates are
// these summed and divided by effective observing time (below), which turns them into M5-and-up a year: the
// maximum-likelihood way of combining eras with different completeness.
export function contribution(q, s = HIST.S) {
  const mc = eraMc(yearOf(q.time));
  if (q.mag < mc - 1e-9) return 0;
  return 10 ** (s * (q.mag - mc)) * (HIST.B - s) / HIST.B;
}
// Effective observing time between two years, in years of M5-complete observing: an era complete only to M7.5 sees
// 10^-2.5 as many quakes, so a year of it counts as 10^-2.5 years.
export function effectiveYears(y0, y1) {
  let t = 0;
  const eras = HIST.ERA_MC;
  for (let k = 0; k < eras.length; k++) {
    const a = Math.max(y0, eras[k][0]), b = Math.min(y1, k + 1 < eras.length ? eras[k + 1][0] : Infinity);
    if (b > a) t += (b - a) * 10 ** (-HIST.B * (eras[k][1] - HIST.REF_M));
  }
  return t;
}
// The same, with each moment weighted by exp(-age / tau) (age measured back from y1).
export function effectiveYearsDecayed(y0, y1, tau) {
  let t = 0;
  const eras = HIST.ERA_MC;
  for (let k = 0; k < eras.length; k++) {
    const a = Math.max(y0, eras[k][0]), b = Math.min(y1, k + 1 < eras.length ? eras[k + 1][0] : Infinity);
    if (b > a) t += tau * (Math.exp(-(y1 - b) / tau) - Math.exp(-(y1 - a) / tau)) * 10 ** (-HIST.B * (eras[k][1] - HIST.REF_M));
  }
  return t;
}
