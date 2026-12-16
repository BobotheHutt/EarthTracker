// Volcano unrest (Research view): M4+ quakes near each volcano in the past 14 days against that volcano's own normal.
// Shared by the daily GitHub job (tools/build-history.mjs, which works out every volcano's normal), the page
// (js/map/volcano-unrest.js, which counts the recent quakes) and the backtest (tools/backtest-volcano-unrest.mjs).
//
// Settings chosen and checked by the backtest on the USGS catalogue against the Smithsonian's eruptions, 1980-2025: a
// volcano normally has about a 1 in 1,000 chance of starting to erupt in any 14 days; with an M4+ quake within 30 km in
// the past 14 days about 2 in 1,000; when that many quakes is rarer than 1 in 10,000 for that volcano about 5 in 1,000;
// at volcanoes quiet for 10 years the chance rose up to about 18 times their (lower) normal. It held in 1980-2002 and in
// 2002-2025 alike. Only about 3 in 100 eruptions had any M4+ quake nearby first: most warning signs are small quakes
// that only local networks record. Wider radii (50 km), longer windows (30-365 days) and dropping aftershocks did no better.
import { poissonTail } from './history.js';

export const UNREST = {
  R_KM: 30,               // around the volcano
  DAYS: 14,               // recent window, and the "next" window the backtest checked
  MAX_DEPTH: 40,          // km; deeper quakes are not from the volcano
  MIN_MAG: 4,
  FROM: Date.UTC(1973, 0, 1),   // the normal is counted from here (USGS's modern catalogue) to the start of the window
  REGIONAL_KM: 200,       // a tenth of the normal comes from the wider region, so a volcano with no quakes on record
  REGIONAL_SHARE: 0.1,    // doesn't make its first one look impossible
  FLOOR_PER_DAY: 1e-6,
  UNUSUAL: 2,             // score from which it is "unusual" (1 in 100)
  VERY: 4,                // and "very unusual" (1 in 10,000)
  QUIET_YEARS: 10
};
const DAY = 86400e3, RAD = Math.PI / 180;
export const kmBetween = (a1, o1, a2, o2) => {
  const a = Math.sin((a2 - a1) * RAD / 2) ** 2 + Math.cos(a1 * RAD) * Math.cos(a2 * RAD) * Math.sin((o2 - o1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
};
export const counts = (q, o = UNREST) => q.mag >= o.MIN_MAG && q.depth <= o.MAX_DEPTH;
// how unlikely n quakes are by chance when expected is normal: -log10 of the chance (2 = 1 in 100)
export const unrestScore = (n, expected) => (n > 0 ? -Math.log10(Math.max(1e-300, poissonTail(n, expected))) : 0);
export const unrestLevel = (score, o = UNREST) => (score >= o.VERY ? 2 : score >= o.UNUSUAL ? 1 : 0);

// A grid of the quakes that count, for looking up the ones near a point.
export function quakeGrid(quakes, o = UNREST) {
  const g = new Map();
  for (const q of quakes) {
    if (!counts(q, o)) continue;
    const k = Math.floor(q.lat) * 1000 + ((Math.floor(q.lon) % 360) + 360) % 360;
    let l = g.get(k); if (!l) g.set(k, l = []); l.push(q);
  }
  return g;
}
export function near(grid, lat, lon, r) {
  const out = [], dl = Math.ceil(r / 111) + 1, dk = Math.ceil(r / (111 * Math.max(0.1, Math.cos(lat * RAD)))) + 1;
  for (let a = Math.floor(lat) - dl; a <= Math.floor(lat) + dl; a++) for (let b = -dk; b <= dk; b++) {
    const l = grid.get(a * 1000 + (((Math.floor(lon) + b) % 360) + 360) % 360);
    if (l) for (const q of l) { const d = kmBetween(lat, lon, q.lat, q.lon); if (d <= r) out.push({ q, d }); }
  }
  return out;
}

// Each volcano's normal: the expected number of counting quakes within R_KM in DAYS, from FROM to the start of the
// window, scaled by how the whole catalogue around volcanoes runs in the window against its own long run (so a change in
// how quakes are recorded doesn't count as unrest). quakes: {time, lat, lon, depth, mag}; volcanoes: {id, name, lat, lon,
// country, last}. Returns { ratio, list: [[id, name, lat, lon, normal, country, last]], recent: [[time, lat, lon, depth, mag]] }
// (recent: the counting quakes of the past DAYS anywhere, so the page needn't load more to count them, even in January).
export function unrestNormals(quakes, volcanoes, now, o = UNREST) {
  const W = o.DAYS * DAY, cut = now - W, span = cut - o.FROM;
  const grid = quakeGrid(quakes.filter(q => q.time >= o.FROM && q.time < now), o);
  const regional = new Set(), rows = [];
  for (const v of volcanoes) {
    const loc = near(grid, v.lat, v.lon, o.R_KM), reg = near(grid, v.lat, v.lon, o.REGIONAL_KM);
    reg.forEach(x => regional.add(x.q));
    const before = (l) => l.filter(x => x.q.time < cut).length / span;
    const rate = (1 - o.REGIONAL_SHARE) * before(loc) + o.REGIONAL_SHARE * before(reg) * (o.R_KM / o.REGIONAL_KM) ** 2 + o.FLOOR_PER_DAY / DAY;
    rows.push([v, rate * W]);
  }
  let inW = 0, past = 0;
  for (const q of regional) q.time >= cut ? inW++ : past++;
  const ratio = past ? (inW / W) / (past / span) : 1;
  const recent = quakes.filter(q => q.time >= cut && q.time < now && counts(q, o)).map(q => [q.time, +q.lat.toFixed(3), +q.lon.toFixed(3), +q.depth.toFixed(1), +q.mag.toFixed(2)]);
  return { ratio: +ratio.toFixed(3), list: rows.map(([v, e]) => [v.id, v.name, v.lat, v.lon, +(e * ratio).toPrecision(3), v.country || '', v.last ?? null]), recent };
}
