// Hot zones: places that are busier than normal right now, measured against their own background rate (background.js).
//
// For every 0.2-degree cell with recent quakes, count the quakes at or above the local completeness magnitude in that cell and
// the 8 around it (about 65 x 65 km), over the last 3 hours and the last 24 hours. The background says how many to expect.
// If that many (or more) would be very unlikely at the normal rate (probability at most P_MAX) and there are at least
// MIN_K of them, the place is hot. The probability allows for the catalogue's own burstiness (background.js step 4): a
// negative binomial with the catalogue's r, which is plain Poisson where few quakes are expected and wider where many are,
// so a place that always has dozens of small quakes a day isn't hot on an ordinary busy day. Neighbouring hot cells are merged into one hot zone.
//
// Each catalogue is counted against its own normal. A national network sees many quakes the US network misses (and the other
// way round), so mixing them would make a place look busier than normal just because more of its quakes are being seen. So
// for each catalogue with a background (USGS, EMSC, JMA, INGV, ...) the test counts only the quakes that catalogue listed,
// with its own magnitudes and its own completeness: Japan's network is complete to about M1 there, USGS only to about M4.5.
// Where several catalogues are tested in the same place, the bar is raised for each (P_MAX divided by the number of
// catalogues tested there, Bonferroni), so having more catalogues doesn't make false alarms more likely.
//
// This is fair across the world: a place that always has many small quakes (The Geysers, Hawaii) only lights up when it is
// busier than its own normal, and a quiet place can light up with a few quakes if those few are unusual there.
// No imports: the grid comes with the background (prepareBackground), so this file also loads in the background thread.

export const HOT = {
  P_MAX: 1e-6,
  MIN_K: 4,
  WINDOWS: [['3h', 3 * 3600e3], ['24h', 24 * 3600e3]]
};

// log10 of P(X >= k) for X ~ Poisson(lambda), summed in log space so tiny probabilities don't underflow.
const LN10 = Math.log(10);
const lnFact = (() => { const t = [0]; return (k) => { while (t.length <= k) t.push(t[t.length - 1] + Math.log(t.length)); return t[k]; }; })();
export function log10PoissonTail(k, lambda) {
  if (k <= 0) return 0;
  if (lambda <= 0) return -Infinity;
  if (k <= lambda) {                                   // the bulk: 1 - P(X < k), fine in ordinary arithmetic
    let s = 0, term = Math.exp(-lambda); for (let i = 0; i < k; i++) { s += term; term *= lambda / (i + 1); }
    return Math.log10(Math.max(1e-300, 1 - s));
  }
  let lnTerm = -lambda + k * Math.log(lambda) - lnFact(k), lnSum = lnTerm;
  for (let i = k + 1; i < k + 1000; i++) {
    lnTerm += Math.log(lambda / i);
    if (lnTerm < lnSum - 40) break;
    lnSum = lnSum + Math.log1p(Math.exp(lnTerm - lnSum));
  }
  return Math.min(0, lnSum / LN10);
}

// ln Gamma(x), x > 0 (Lanczos, g = 7)
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lnGamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1; let a = LG[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

// log10 of P(X >= k) for X negative binomial with mean mu and size r (variance mu + mu^2 / r). r Infinity (or huge): Poisson.
export function log10CountTail(k, mu, r = Infinity) {
  if (!(r < 1e6)) return log10PoissonTail(k, mu);
  if (k <= 0) return 0;
  if (mu <= 0) return -Infinity;
  const lnP = Math.log(r / (r + mu)), lnQ = Math.log(mu / (r + mu));
  const lnPmf = (x) => lnGamma(x + r) - lnGamma(r) - lnFact(x) + r * lnP + x * lnQ;
  if (k <= mu) {                                       // the bulk: 1 - P(X < k)
    let s = 0; for (let x = 0; x < k; x++) s += Math.exp(lnPmf(x));
    return Math.log10(Math.max(1e-300, 1 - s));
  }
  let lnTerm = lnPmf(k), lnSum = lnTerm;
  for (let x = k; x < k + 200000; x++) {
    lnTerm += Math.log((x + r) / (x + 1)) + lnQ;
    if (lnTerm < lnSum - 40) break;
    lnSum = lnSum + Math.log1p(Math.exp(lnTerm - lnSum));
  }
  return Math.min(0, lnSum / LN10);
}

// The magnitude catalogue `name` gave a quake, or undefined if it didn't list it. Quakes from mergeCatalogues carry `cats`
// ({USGS: 4.4, JMA: 4.6}); a quake without it counts for its own `source` only. name null: every quake, as listed.
function magBy(e, name) {
  if (name === null) return e.mag;
  if (e.cats) return e.cats[name];
  return e.source === name ? e.mag : undefined;
}

// quakes: live quakes (every magnitude), each with `cats` or `source`; bg: prepareBackgrounds(...) (one background per
// catalogue), or a single prepareBackground(...) (every quake counted against it). Returns hot zones, most unusual first.
export function findHotZones(quakes, nowMs, bg, opts = {}) {
  const o = { ...HOT, ...opts };
  if (!bg) return [];
  const tests = bg.sources ? [...bg.sources.entries()] : [[null, bg]];
  const grid = bg;   // the grid functions (cellOf, neighbours, cellBounds) are on both shapes
  const logPmax = Math.log10(o.P_MAX);
  const hotCells = new Map();                          // centre cell -> best test result
  for (const [win, ms] of o.WINDOWS) {
    const days = ms / 86400e3, recent = quakes.filter(e => e.time > nowMs - ms && e.time <= nowMs && Number.isFinite(e.lat) && Number.isFinite(e.lon));
    const perCat = tests.map(([name, b]) => {
      const byCell = new Map();
      for (const e of recent) {
        const m = magBy(e, name);
        if (!Number.isFinite(m)) continue;
        const c = grid.cellOf(e.lat, e.lon);
        if (m < b.mcOfCell(c) - 1e-9) continue;
        if (!byCell.has(c)) byCell.set(c, []); byCell.get(c).push(e);
      }
      return { name, b, byCell };
    });
    const centres = new Set(); for (const t of perCat) for (const c of t.byCell.keys()) centres.add(c);
    for (const c of centres) {
      const nbs = grid.neighbours(c), results = [];
      for (const t of perCat) {
        let k = 0, lambda = 0;
        for (const nb of nbs) { k += t.byCell.get(nb)?.length || 0; lambda += t.b.perDay(nb) * days; }
        if (k >= o.MIN_K) results.push({ t, k, lambda, lp: log10CountTail(k, lambda, t.b.r) });
      }
      if (!results.length) continue;
      const best = results.reduce((a, r) => (r.lp < a.lp ? r : a));
      const adjusted = best.lp + Math.log10(results.length);   // Bonferroni over the catalogues tested here
      if (adjusted > logPmax) continue;
      const cur = hotCells.get(c);
      if (!cur || adjusted < cur.log10p) {
        hotCells.set(c, { log10p: adjusted, k: best.k, expected: best.lambda, window: win, source: best.t.name, tested: results.length,
          mc: best.t.b.mcOfCell(c), events: nbs.flatMap(nb => best.t.byCell.get(nb) || []) });
      }
    }
  }
  // merge touching hot cells (8-neighbour) into zones
  const seen = new Set(), zones = [];
  for (const c of hotCells.keys()) {
    if (seen.has(c)) continue;
    const comp = [c], stack = [c]; seen.add(c);
    while (stack.length) { const x = stack.pop(); for (const nb of grid.neighbours(x)) if (hotCells.has(nb) && !seen.has(nb)) { seen.add(nb); comp.push(nb); stack.push(nb); } }
    let best = null; const evs = new Map();
    for (const x of comp) { const h = hotCells.get(x); if (!best || h.log10p < best.log10p) best = h; }
    for (const x of comp) { const h = hotCells.get(x); if (h.source === best.source) for (const e of h.events) evs.set(e.id, e); }
    const list = [...evs.values()].sort((a, b) => a.time - b.time);
    const lon0 = list[0].lon, unwrap = (lon) => lon - 360 * Math.round((lon - lon0) / 360);
    const lonU = list.reduce((s, e) => s + unwrap(e.lon), 0) / list.length;
    // the area tested: every hot cell with the 8 around it. Its outline is the cell edges with no area cell on the other side,
    // as [[lat, lon], [lat, lon]] segments with longitudes unwrapped around the first quake (so it never splits at 180)
    const area = [...new Set(comp.flatMap(x => grid.neighbours(x)))].sort((a, b) => a - b), inArea = new Set(area), edges = [], rects = [];
    for (const x of area) {
      const [[s, w], [n, e]] = grid.cellBounds(x), mlat = (s + n) / 2, mlon = (w + e) / 2, d = n - s;
      const W = unwrap(w), E = W + (e - w);
      rects.push([[s, W], [n, E]]);
      const side = (dlat, dlon) => { const la = mlat + dlat * d; return la < -90 || la > 90 || !inArea.has(grid.cellOf(la, mlon + dlon * d)); };
      if (side(1, 0)) edges.push([[n, W], [n, E]]);
      if (side(-1, 0)) edges.push([[s, W], [s, E]]);
      if (side(0, 1)) edges.push([[s, E], [n, E]]);
      if (side(0, -1)) edges.push([[s, W], [n, W]]);
    }
    zones.push({
      id: `hot-${comp.slice().sort((a, b) => a - b)[0]}`, cells: comp, window: best.window, k: best.k, expected: best.expected,
      ratio: best.k / Math.max(1e-9, best.expected), log10p: best.log10p,
      lat: list.reduce((s, e) => s + e.lat, 0) / list.length, lon: ((lonU + 540) % 360) - 180,
      maxMag: Math.max(...list.map(e => e.mag)), mc: best.mc, source: best.source, tested: best.tested, events: list, area, rects, edges
    });
  }
  return zones.sort((a, b) => a.log10p - b.log10p);
}
