// Hot zones: places that are busier than normal right now, measured against their own background rate (background.js).
//
// For every 0.2-degree cell with recent quakes, count the quakes at or above the local completeness magnitude in that cell and
// the 8 around it (about 65 x 65 km), over the last 3 hours and the last 24 hours. The background says how many to expect.
// If that many (or more) would be very unlikely at the normal rate (Poisson probability at most P_MAX) and there are at least
// MIN_K of them, the place is hot. Neighbouring hot cells are merged into one hot zone.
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

// quakes: live quakes (every magnitude); bg: prepareBackground(...). Returns hot zones, most unusual first.
export function findHotZones(quakes, nowMs, bg, opts = {}) {
  const o = { ...HOT, ...opts };
  if (!bg) return [];
  const logPmax = Math.log10(o.P_MAX);
  const hotCells = new Map();                          // centre cell -> best test result
  for (const [win, ms] of o.WINDOWS) {
    const byCell = new Map();
    for (const e of quakes) {
      if (!(e.time > nowMs - ms && e.time <= nowMs) || !Number.isFinite(e.mag) || !Number.isFinite(e.lat) || !Number.isFinite(e.lon)) continue;
      const c = bg.cellOf(e.lat, e.lon);
      if (e.mag < bg.mcOfCell(c) - 1e-9) continue;
      if (!byCell.has(c)) byCell.set(c, []); byCell.get(c).push(e);
    }
    const days = ms / 86400e3;
    for (const c of byCell.keys()) {
      let k = 0, lambda = 0;
      for (const nb of bg.neighbours(c)) { k += byCell.get(nb)?.length || 0; lambda += bg.perDay(nb) * days; }
      if (k < o.MIN_K) continue;
      const lp = log10PoissonTail(k, lambda);
      if (lp > logPmax) continue;
      const cur = hotCells.get(c);
      if (!cur || lp < cur.log10p) hotCells.set(c, { log10p: lp, k, expected: lambda, window: win, events: bg.neighbours(c).flatMap(nb => byCell.get(nb) || []) });
    }
  }
  // merge touching hot cells (8-neighbour) into zones
  const seen = new Set(), zones = [];
  for (const c of hotCells.keys()) {
    if (seen.has(c)) continue;
    const comp = [c], stack = [c]; seen.add(c);
    while (stack.length) { const x = stack.pop(); for (const nb of bg.neighbours(x)) if (hotCells.has(nb) && !seen.has(nb)) { seen.add(nb); comp.push(nb); stack.push(nb); } }
    let best = null; const evs = new Map();
    for (const x of comp) { const h = hotCells.get(x); if (!best || h.log10p < best.log10p) best = h; for (const e of h.events) evs.set(e.id, e); }
    const list = [...evs.values()].sort((a, b) => a.time - b.time);
    const lon0 = list[0].lon, unwrap = (lon) => lon - 360 * Math.round((lon - lon0) / 360);
    const lonU = list.reduce((s, e) => s + unwrap(e.lon), 0) / list.length;
    // the area tested: every hot cell with the 8 around it. Its outline is the cell edges with no area cell on the other side,
    // as [[lat, lon], [lat, lon]] segments with longitudes unwrapped around the first quake (so it never splits at 180)
    const area = [...new Set(comp.flatMap(x => bg.neighbours(x)))].sort((a, b) => a - b), inArea = new Set(area), edges = [], rects = [];
    for (const x of area) {
      const [[s, w], [n, e]] = bg.cellBounds(x), mlat = (s + n) / 2, mlon = (w + e) / 2, d = n - s;
      const W = unwrap(w), E = W + (e - w);
      rects.push([[s, W], [n, E]]);
      const side = (dlat, dlon) => { const la = mlat + dlat * d; return la < -90 || la > 90 || !inArea.has(bg.cellOf(la, mlon + dlon * d)); };
      if (side(1, 0)) edges.push([[n, W], [n, E]]);
      if (side(-1, 0)) edges.push([[s, W], [s, E]]);
      if (side(0, 1)) edges.push([[s, E], [n, E]]);
      if (side(0, -1)) edges.push([[s, W], [n, W]]);
    }
    zones.push({
      id: `hot-${comp.slice().sort((a, b) => a - b)[0]}`, cells: comp, window: best.window, k: best.k, expected: best.expected,
      ratio: best.k / Math.max(1e-9, best.expected), log10p: best.log10p,
      lat: list.reduce((s, e) => s + e.lat, 0) / list.length, lon: ((lonU + 540) % 360) - 180,
      maxMag: Math.max(...list.map(e => e.mag)), mc: bg.mcAt(list[0].lat, list[0].lon), events: list, area, rects, edges
    });
  }
  return zones.sort((a, b) => a.log10p - b.log10p);
}
