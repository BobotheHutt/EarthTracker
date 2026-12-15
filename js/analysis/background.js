// What is normal for each place: the background earthquake rate, built from a year of each catalogue's own history.
// One background per catalogue (USGS, EMSC, JMA, INGV, ...): a catalogue is only ever compared with its own past, because
// catalogues see different quakes (a national network records small quakes the US network misses, and the other way round).
// Plain functions with no DOM and no imports, so they run in Node (the daily GitHub job and the backtest) and in the page.
//
//   1. Completeness (Mc): the smallest magnitude the network reliably records, per 1-degree block. Maximum-curvature method
//      (the most common magnitude, plus 0.2; Wiemer & Wyss 2000, Woessner & Wiemer 2005) on the block and its neighbours.
//      Where there are too few quakes to tell, Mc is 4.5 (roughly what the USGS catalogue is complete to worldwide).
//   2. Declustering: quakes triggered by an earlier quake are removed, so one big sequence last year doesn't make a place look
//      permanently busy. The test is the same nearest-neighbour link the sequences use (sequences.js, Zaliapin & Ben-Zion):
//      a quake is triggered if some earlier quake has eta = (years apart) x (km apart)^1.6 x 10^(-magnitude) below 10^-5.
//      This scales with magnitude, so the aftershocks of an M5 are removed for months while a tiny quake only claims what
//      follows within minutes and a kilometre or two. In very dense places (The Geysers) it also links much of the ordinary
//      drizzle, so the count with triggered quakes left in is published as well. (Gardner & Knopoff windows were tried first:
//      their M3 window, 23 km and 13 days, swallowed almost all of The Geysers.)
//   3. Count: for each 0.2-degree cell, the remaining quakes at or above that block's Mc. Expected per day = count / days.
//      The count with triggered quakes left in is published too: in dense places the link also catches ordinary clustering.
//   4. Burstiness (r): small quakes come in bursts, so in a place that averages 24 a day, a day of 50 is ordinary, while a
//      Poisson count would call it near-impossible. For every busy neighbourhood (3 x 3 cells, at least R_MIN_PER_DAY a day) the
//      spread of its ordinary days is measured: the interquartile range of the daily counts, so one big sequence last year
//      doesn't count as ordinary. That gives a negative-binomial size, r = mean^2 / (variance - mean); the catalogue's r is
//      the median over its busy places. Left out (plain Poisson) when the catalogue has fewer than R_MIN_PLACES busy places
//      or its typical place isn't burstier than Poisson.
export const BG = {
  CELL: 0.2,          // degrees, the rate grid
  BLOCK: 1,           // degrees, the completeness grid
  MC_DEFAULT: 4.5,
  MC_MAX: 5.0,
  MC_MIN_EVENTS: 50,  // quakes needed to estimate Mc
  // the link, as SEQ in sequences.js (copied, not imported, so this file has no imports; test-hot-zones.mjs checks they match)
  DF: 1.6, B: 1.0, LOG_ETA0: -5, R_MIN_KM: 0.5, T_MIN_S: 1,
  FLOOR: 0.5,         // a cell with no background quakes is treated as having had this many in the period
  R_MIN_PER_DAY: 2,   // a neighbourhood this busy (quakes above Mc a day) is used to measure burstiness
  R_MIN_PLACES: 5
};

const CCOLS = Math.round(360 / BG.CELL), CROWS = Math.round(180 / BG.CELL);
const BCOLS = Math.round(360 / BG.BLOCK), BROWS = Math.round(180 / BG.BLOCK);
const RAD = Math.PI / 180;
const wrap = (lon) => ((lon + 180) % 360 + 360) % 360;   // 0..360 from 180W

export const cellOf = (lat, lon) => Math.min(CROWS - 1, Math.max(0, Math.floor((lat + 90) / BG.CELL))) * CCOLS + (Math.floor(wrap(lon) / BG.CELL) % CCOLS);
export const blockOf = (lat, lon) => Math.min(BROWS - 1, Math.max(0, Math.floor((lat + 90) / BG.BLOCK))) * BCOLS + (Math.floor(wrap(lon) / BG.BLOCK) % BCOLS);
export const blockOfCell = (c) => { const r = Math.floor(c / CCOLS), k = c % CCOLS; return Math.floor(r * BG.CELL / BG.BLOCK) * BCOLS + Math.floor(k * BG.CELL / BG.BLOCK); };
// the 3 x 3 cells around a cell (columns wrap round the world; rows stop at the poles)
export function cellNeighbours(c) {
  const r = Math.floor(c / CCOLS), k = c % CCOLS, out = [];
  for (let dr = -1; dr <= 1; dr++) { const rr = r + dr; if (rr < 0 || rr >= CROWS) continue; for (let dk = -1; dk <= 1; dk++) out.push(rr * CCOLS + (k + dk + CCOLS) % CCOLS); }
  return out;
}
function blockNeighbours(b, ring) {
  const r = Math.floor(b / BCOLS), k = b % BCOLS, out = [];
  for (let dr = -ring; dr <= ring; dr++) { const rr = r + dr; if (rr < 0 || rr >= BROWS) continue; for (let dk = -ring; dk <= ring; dk++) out.push(rr * BCOLS + (k + dk + BCOLS) % BCOLS); }
  return out;
}

// a cell's corners: [[south, west], [north, east]] in degrees (west from -180)
export function cellBounds(c) {
  const r = Math.floor(c / CCOLS), k = c % CCOLS;
  return [[-90 + r * BG.CELL, -180 + k * BG.CELL], [-90 + (r + 1) * BG.CELL, -180 + (k + 1) * BG.CELL]];
}

// Maximum curvature: the most common magnitude (0.1 bins) plus 0.2. Null if too few quakes.
export function estimateMc(mags) {
  if (mags.length < BG.MC_MIN_EVENTS) return null;
  const h = new Map(); let best = null, bn = 0;
  for (const m of mags) { const b = Math.round(m * 10); const n = (h.get(b) || 0) + 1; h.set(b, n); if (n > bn || (n === bn && b < best)) { bn = n; best = b; } }
  return Math.round(best + 2) / 10;
}

// Wells & Coppersmith (1994) rupture length: how far a link may reach, as in sequences.js
const maxLinkKm = (m) => 20 + 2 * 10 ** (-2.44 + 0.59 * m);
const BIG = 6.9;   // parents above this can reach beyond the neighbouring blocks; they are checked from a separate list

function kmBetween(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Marks triggered quakes: returns a Uint8Array, 1 = linked to an earlier quake. `q` must be sorted by time.
// Only the question "is there any parent below the cut-off" matters, so each search stops at the first one found, and walks back
// through a block only while the biggest quake left in it could still be close enough in time.
export function decluster(q) {
  const n = q.length, dep = new Uint8Array(n), eta0 = 10 ** BG.LOG_ETA0, rMinDf = BG.R_MIN_KM ** BG.DF, YEAR_MS = 365.25 * 86400e3;
  const blk = q.map(e => blockOf(e.lat, e.lon)), byBlock = new Map(), pos = new Int32Array(n), big = [];
  q.forEach((e, i) => { if (!byBlock.has(blk[i])) byBlock.set(blk[i], []); const l = byBlock.get(blk[i]); pos[i] = l.length; l.push(i); if (e.mag > BIG) big.push(i); });
  const prefMax = new Map();             // per block: biggest magnitude among its first k quakes
  for (const [b, l] of byBlock) { const m = new Float64Array(l.length); let x = -Infinity; l.forEach((i, k) => { x = Math.max(x, q[i].mag); m[k] = x; }); prefMax.set(b, m); }
  const links = (i, j) => {
    const t = Math.max(BG.T_MIN_S * 1000, q[j].time - q[i].time) / YEAR_MS * 10 ** (-BG.B * q[i].mag);
    if (t * rMinDf >= eta0) return false;
    const r = kmBetween(q[i].lat, q[i].lon, q[j].lat, q[j].lon);
    return r <= maxLinkKm(q[i].mag) && t * Math.max(BG.R_MIN_KM, r) ** BG.DF < eta0;
  };
  for (let j = 1; j < n; j++) {
    const e = q[j];
    let found = false;
    for (const i of big) { if (i >= j) break; if (links(i, j)) { found = true; break; } }
    const rowRing = 1, colRing = Math.min(BCOLS / 2, Math.ceil(1 / Math.max(0.05, Math.cos(e.lat * RAD))));
    const r0 = Math.floor(blk[j] / BCOLS), c0 = blk[j] % BCOLS;
    for (let dr = -rowRing; dr <= rowRing && !found; dr++) {
      const rr = r0 + dr; if (rr < 0 || rr >= BROWS) continue;
      for (let dc = -colRing; dc <= colRing && !found; dc++) {
        const b = rr * BCOLS + (c0 + dc + BCOLS) % BCOLS, l = byBlock.get(b); if (!l) continue;
        const pm = prefMax.get(b);
        let k;
        if (b === blk[j]) k = pos[j] - 1;
        else { let lo = 0, hi = l.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid] < j) lo = mid + 1; else hi = mid; } k = lo - 1; }
        for (; k >= 0; k--) {
          const i = l[k];
          if (Math.max(BG.T_MIN_S * 1000, e.time - q[i].time) / YEAR_MS * 10 ** (-BG.B * pm[k]) * rMinDf >= eta0) break;
          if (links(i, j)) { found = true; break; }
        }
      }
    }
    if (found) dep[j] = 1;
  }
  return dep;
}

// Builds the background from `quakes` (every magnitude) between startMs and endMs.
// Returns a small JSON-able object: Mc per block (only where it differs from the default) and counts per cell as flat arrays
// [cell, count, cell, count, ...]: `n` without triggered quakes, `nAll` with them (the backtest compares the two).
// opts.decluster false: skip finding triggered quakes (the page only uses nAll; `n` is then left out).
export function buildBackground(quakes, startMs, endMs, opts = {}) {
  const withN = opts.decluster !== false;
  const q = quakes.filter(e => Number.isFinite(e.mag) && Number.isFinite(e.lat) && Number.isFinite(e.lon) && e.time >= startMs && e.time < endMs)
    .sort((a, b) => a.time - b.time);
  const magsByBlock = new Map();
  for (const e of q) { const b = blockOf(e.lat, e.lon); if (!magsByBlock.has(b)) magsByBlock.set(b, []); magsByBlock.get(b).push(e.mag); }
  const mc = new Map();
  for (const b of magsByBlock.keys()) {
    let est = null;
    for (const ring of [1, 2]) {
      const mags = []; for (const nb of blockNeighbours(b, ring)) { const m = magsByBlock.get(nb); if (m) for (const x of m) mags.push(x); }
      est = estimateMc(mags); if (est !== null) break;
    }
    mc.set(b, est === null ? BG.MC_DEFAULT : Math.min(BG.MC_MAX, est));
  }
  const dep = withN ? decluster(q) : new Uint8Array(q.length);
  const counts = new Map(), countsAll = new Map(), daily = new Map(), nd = Math.floor((endMs - startMs) / 86400e3);
  q.forEach((e, i) => {
    const m = mc.get(blockOf(e.lat, e.lon)) ?? BG.MC_DEFAULT;
    if (e.mag < m - 1e-9) return;
    const c = cellOf(e.lat, e.lon);
    countsAll.set(c, (countsAll.get(c) || 0) + 1);
    if (!dep[i]) counts.set(c, (counts.get(c) || 0) + 1);
    const d = Math.floor((e.time - startMs) / 86400e3);
    if (d < nd) { let a = daily.get(c); if (!a) daily.set(c, a = new Uint32Array(nd)); a[d]++; }
  });
  const r = burstiness(countsAll, daily, nd);
  const flat = (map) => { const out = []; [...map.entries()].sort((a, b) => a[0] - b[0]).forEach(([c, n]) => out.push(c, n)); return out; };
  const mcFlat = [];
  [...mc.entries()].sort((a, b) => a[0] - b[0]).forEach(([b, v]) => { if (v !== BG.MC_DEFAULT) mcFlat.push(b, Math.round(v * 10)); });
  return {
    v: 1, start: startMs, end: endMs, days: (endMs - startMs) / 86400e3, cell: BG.CELL, block: BG.BLOCK, mcDefault: BG.MC_DEFAULT,
    floor: BG.FLOOR, quakes: q.length, mc: mcFlat, nAll: flat(countsAll), ...(r ? { r } : {}),
    ...(withN ? { triggered: dep.reduce((a, x) => a + x, 0), n: flat(counts) } : {})
  };
}

// Step 4: the median negative-binomial size over busy neighbourhoods, from the spread of their ordinary days (see the top).
function burstiness(countsAll, daily, nd) {
  if (nd < 30) return null;
  const rs = [], sums = new Float64Array(nd), sorted = new Float64Array(nd);
  for (const c of countsAll.keys()) {
    const nbs = cellNeighbours(c);
    let total = 0; for (const nb of nbs) total += countsAll.get(nb) || 0;
    const mean = total / nd;
    if (mean < BG.R_MIN_PER_DAY) continue;
    sums.fill(0); for (const nb of nbs) { const a = daily.get(nb); if (a) for (let d = 0; d < nd; d++) sums[d] += a[d]; }
    sorted.set(sums); sorted.sort();
    const iqr = sorted[Math.floor(nd * 0.75)] - sorted[Math.floor(nd * 0.25)], v = (iqr / 1.349) ** 2;
    rs.push(v > mean ? mean * mean / (v - mean) : Infinity);
  }
  if (rs.length < BG.R_MIN_PLACES) return null;
  rs.sort((a, b) => a - b);
  const med = rs[Math.floor(rs.length / 2)];
  return Number.isFinite(med) ? Math.max(1, Math.round(med * 10) / 10) : null;
}

// Turns the published object into fast lookups for the live test. counts: 'nAll' (everything counted, the default) or 'n'
// (triggered quakes removed). The backtest (Dec 2026) found the same 7 of 8 real sequences either way, but 'n' raised 16 false
// alarms in 48 ordinary place-days against 3 for 'nAll' (at P_MAX 1e-6): removing triggered quakes also removes ordinary
// clustering in busy places like The Geysers and Hawaii, which then look busier than normal every day.
export function prepareBackground(json, counts = 'nAll') {
  if (!json || json.v !== 1 || json.cell !== BG.CELL || json.block !== BG.BLOCK) return null;
  const mc = new Map(), n = new Map();
  for (let i = 0; i + 1 < json.mc.length; i += 2) mc.set(json.mc[i], json.mc[i + 1] / 10);
  const arr = json[counts] || json.nAll || json.n || [];
  for (let i = 0; i + 1 < arr.length; i += 2) n.set(arr[i], arr[i + 1]);
  const mcOfBlock = (b) => mc.get(b) ?? json.mcDefault;
  return {
    days: json.days, end: json.end, r: json.r > 0 ? json.r : Infinity,   // Infinity: plain Poisson
    mcAt: (lat, lon) => mcOfBlock(blockOf(lat, lon)),
    mcOfCell: (c) => mcOfBlock(blockOfCell(c)),
    perDay: (c) => Math.max(n.get(c) || 0, json.floor) / json.days,
    // the grid, passed along so hot-zones.js needs no imports (the background thread can't use the page's import map)
    cellOf, neighbours: cellNeighbours, cellBounds
  };
}

// The daily file with one background per catalogue: {v: 2, cell, block, built, sources: {USGS: <buildBackground output>, ...}}.
// Returns {sources: Map(name -> prepared background), cellOf, neighbours, cellBounds}, or null if the file isn't usable.
// A version-1 file (USGS only) is read as a single source, USGS.
export function prepareBackgrounds(json, counts = 'nAll') {
  if (json?.v === 1) { const one = prepareBackground(json, counts); return one && { sources: new Map([['USGS', one]]), cellOf, neighbours: cellNeighbours, cellBounds }; }
  if (!json || json.v !== 2 || json.cell !== BG.CELL || json.block !== BG.BLOCK || !json.sources) return null;
  const sources = new Map();
  for (const [name, b] of Object.entries(json.sources)) {
    const p = prepareBackground({ ...b, v: 1, cell: json.cell, block: json.block }, counts);
    if (p) sources.set(name, p);
  }
  return sources.size ? { sources, built: json.built, cellOf, neighbours: cellNeighbours, cellBounds } : null;
}
