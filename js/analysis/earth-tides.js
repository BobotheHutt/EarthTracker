// Earth tides and the Moon's phase, for the Research view "Tides & full moons" (js/map/tides-layer.js). The Moon and the
// Sun stretch the solid Earth as they do the sea: the ground rises and falls by up to about 30 cm twice a day, most at new
// and full moon (spring tides). The idea: the extra stress tips faults that are ready to break. Shared by the daily GitHub
// job (tools/build-history.mjs, which tests it on the record) and the backtest (tools/backtest-tides.mjs).
//
// What the USGS catalogue says (tools/backtest-tides.mjs, Gardner-Knopoff mainshocks):
// - The Moon's phase: 27,655 M5+ mainshocks no deeper than 70 km since 1976 spread evenly over the month (every eighth
//   within 3% of even; Schuster p 0.3) and over the spring-neap fortnight (p 0.8). Of 1,187 M7+ since 1900, 12.0% came
//   within 1.8 days of a full moon and 10.9% of a new moon, where an even spread gives 12.5% (Hough 2018 found the same).
// - The local tide: 17.05% came within 30 degrees of high tide (an hour around it), against 16.67% for an even spread.
//   A lean of about 1-2% toward just after high tide since 2001 (p 0.02), none in 1976-2000 (p 0.9), none for M5.5+ or
//   M6+. Studies that use each fault's direction find an effect of a few percent for shallow thrust quakes (Cochran et
//   al. 2004; Ide et al. 2016): real, but far too small to tell when a quake will come.
//
// Positions from low-precision formulas (Meeus, Astronomical Algorithms, the largest terms: the Moon to about 0.3 degrees
// and 1,000 km, the Sun to about 0.01 degrees), far closer than a tide needs.

export const TIDES = {
  MIN_MAG: 5, MAX_DEPTH: 70, FROM: 1976,   // mainshocks only (aftershocks follow their mainshock, not the tide)
  BIG: 7, BIG_FROM: 1900,                  // the big ones, for the full-moon question
  STEP_MIN: 5, SPAN_H: 14                  // the tide curve around each quake, to find its phase
};
const RAD = Math.PI / 180, DAY = 86400e3, J2000 = Date.UTC(2000, 0, 1, 12);
const sin = (d) => Math.sin(d * RAD), cos = (d) => Math.cos(d * RAD);
const norm = (d) => ((d % 360) + 360) % 360;
const MOON_GM = 4902.8, SUN_GM = 1.32712e11, AU = 149597870.7, MOON_MEAN_KM = 385001;

// ecliptic longitude and latitude (degrees) and distance (km) of the Moon and the Sun at time t (ms)
export function moonSun(t) {
  const d = (t - J2000) / DAY;
  const Lm = 218.316 + 13.176396 * d, Mm = 134.963 + 13.064993 * d, F = 93.272 + 13.229350 * d, D = 297.850 + 12.190749 * d;
  const Ms = 357.529 + 0.98560028 * d;
  const moonLon = norm(Lm + 6.289 * sin(Mm) + 1.274 * sin(2 * D - Mm) + 0.658 * sin(2 * D) + 0.214 * sin(2 * Mm) - 0.186 * sin(Ms) - 0.114 * sin(2 * F));
  const moonLat = 5.128 * sin(F) + 0.281 * sin(Mm + F) + 0.278 * sin(Mm - F) + 0.173 * sin(2 * D - F);
  const moonKm = 385001 - 20905 * cos(Mm) - 3699 * cos(2 * D - Mm) - 2956 * cos(2 * D) - 570 * cos(2 * Mm);
  const Ls = 280.460 + 0.9856474 * d;
  const sunLon = norm(Ls + 1.915 * sin(Ms) + 0.020 * sin(2 * Ms));
  const sunKm = (1.00014 - 0.01671 * cos(Ms) - 0.00014 * cos(2 * Ms)) * AU;
  return { d, moonLon, moonLat, moonKm, sunLon, sunLat: 0, sunKm };
}

// where a body is overhead: [lat, lon] from its ecliptic position at day d
function overhead(lon, lat, d) {
  const eps = 23.439 - 0.0000004 * d;
  const x = cos(lat) * cos(lon), y = cos(eps) * cos(lat) * sin(lon) - sin(eps) * sin(lat), z = sin(eps) * cos(lat) * sin(lon) + cos(eps) * sin(lat);
  const ra = Math.atan2(y, x) / RAD, dec = Math.asin(z) / RAD, gmst = 280.46061837 + 360.98564736629 * d;
  return [dec, norm(ra - gmst + 180) - 180];
}

// everything about the tide-raising bodies at time t
export function bodies(t) {
  const p = moonSun(t);
  return {
    moon: { at: overhead(p.moonLon, p.moonLat, p.d), km: p.moonKm }, sun: { at: overhead(p.sunLon, 0, p.d), km: p.sunKm },
    elongation: norm(p.moonLon - p.sunLon)   // 0 new moon, 90 first quarter, 180 full moon, 270 last quarter
  };
}

// the tide-raising pull at (lat, lon), degree 2: GM/R^3 (3 cos^2 psi - 1) / 2 of the Moon and the Sun, in units of the
// Moon's at its mean distance overhead (+1). Highest under the Moon and opposite it (the two bulges), lowest 90 degrees away.
export function tidePull(lat, lon, b) {
  let w = 0;
  for (const [x, gm] of [[b.moon, MOON_GM], [b.sun, SUN_GM]]) {
    const c = sin(lat) * sin(x.at[0]) + cos(lat) * cos(x.at[0]) * cos(lon - x.at[1]);
    w += gm / x.km ** 3 * (3 * c * c - 1) / 2;
  }
  return w / (MOON_GM / MOON_MEAN_KM ** 3);
}
export const pullAt = (lat, lon, t) => tidePull(lat, lon, bodies(t));

// the phase of the local tide at time t: 0 at high tide, +-180 at low, negative while rising, positive while falling;
// plus the size of that tide (high minus low pull) for spring and neap tides
export function tidePhase(lat, lon, t, o = TIDES) {
  const step = o.STEP_MIN * 60e3, n = Math.round(o.SPAN_H * 60 / o.STEP_MIN), w = new Float64Array(2 * n + 1);
  for (let i = -n; i <= n; i++) w[i + n] = pullAt(lat, lon, t + i * step);
  let prev = null, next = null;
  for (let i = n; i > 0 && !prev; i--) if ((w[i] >= w[i - 1] && w[i] >= w[i + 1]) || (w[i] <= w[i - 1] && w[i] <= w[i + 1])) prev = [i, w[i] >= w[i - 1]];
  for (let i = n + 1; i < 2 * n && !next; i++) if ((w[i] >= w[i - 1] && w[i] >= w[i + 1]) || (w[i] <= w[i - 1] && w[i] <= w[i + 1])) next = [i, w[i] >= w[i - 1]];
  if (!prev || !next || prev[1] === next[1]) return null;
  const f = (n - prev[0]) / (next[0] - prev[0]);
  return { phase: prev[1] ? 180 * f : -180 + 180 * f, range: Math.abs(w[prev[0]] - w[next[0]]) };
}

// Schuster's test: how likely phases this lined up are by chance, for N phases spread evenly (Tanaka et al. 2002)
export function schuster(phases) {
  let c = 0, s = 0;
  for (const p of phases) { c += cos(p); s += sin(p); }
  const n = phases.length, r2 = c * c + s * s;
  return { n, p: n ? Math.exp(-r2 / n) : 1, mean: norm(Math.atan2(s, c) / RAD), strength: n ? Math.sqrt(r2) / n : 0 };
}

// Mainshocks: Gardner and Knopoff (1974) windows, biggest first: a quake within L(M) km and T(M) days after a bigger one,
// or before it within the same window (foreshocks), is left out.
export function mainshocks(quakes) {
  const qs = quakes.map((q, i) => ({ ...q, i })).sort((a, b) => b.mag - a.mag), out = new Set(qs.map(q => q.i));
  const L = (m) => 10 ** (0.1238 * m + 0.983), T = (m) => (m >= 6.5 ? 10 ** (0.032 * m + 2.7389) : 10 ** (0.5409 * m - 0.547)) * DAY;
  const byTime = [...quakes.keys()].sort((a, b) => quakes[a].time - quakes[b].time), times = byTime.map(i => quakes[i].time);
  const first = (t) => { let lo = 0, hi = times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < t) lo = m + 1; else hi = m; } return lo; };
  for (const q of qs) {
    if (!out.has(q.i)) continue;
    const l = L(q.mag), tw = T(q.mag);
    for (let k = first(q.time - tw); k < times.length && times[k] <= q.time + tw; k++) {
      const j = byTime[k], r = quakes[j];
      if (j === q.i || !out.has(j) || r.mag > q.mag) continue;
      if (Math.abs(r.lat - q.lat) * 111 > l) continue;
      const h = sin((r.lat - q.lat) / 2) ** 2 + cos(q.lat) * cos(r.lat) * sin((r.lon - q.lon) / 2) ** 2;
      if (12742 * Math.asin(Math.min(1, Math.sqrt(h))) <= l) out.delete(j);
    }
  }
  return quakes.filter((_, i) => out.has(i));
}

// When the next new, first quarter, full or last quarter moon comes after t (elongation 0, 90, 180, 270): ms
export function nextPhase(t, target) {
  const ahead = (x) => norm(target - bodies(x).elongation);
  let a = t, step = 6 * 3600e3, prev = ahead(a);
  for (let i = 0; i < 200; i++) { const b = a + step, cur = ahead(b); if (cur > prev + 180 || cur === 0) break; a = b; prev = cur; }
  let lo = a, hi = a + step;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (ahead(m) > 180) hi = m; else lo = m; }
  return Math.round((lo + hi) / 2 / 60e3) * 60e3;
}
export const PHASE_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
export const phaseName = (e) => PHASE_NAMES[Math.floor(norm(e + 22.5) / 45) % 8];

const binsOf = (phases, k, shift = 0) => { const b = new Array(k).fill(0); for (const p of phases) b[Math.floor(norm(p + shift) / (360 / k)) % k]++; return b; };
const summary = (phases) => { const s = schuster(phases); return { n: s.n, p: +s.p.toPrecision(3), strength: +s.strength.toFixed(5), peak: Math.round(s.mean) }; };

// The test, on the record up to `now`: the Moon's phase at each M5+ mainshock no deeper than 70 km since 1976 and at each
// M7+ mainshock since 1900 (in 8ths from new moon, and the spring-neap fortnight), and the local tide's phase at each
// M5+ (in 12ths from low tide through high, -180 to 180), with Schuster's test, and for 1976-2000 and 2001 on apart.
export function testTides(quakes, now, o = TIDES) {
  const pick = (from, min) => mainshocks(quakes.filter(q => q.time >= Date.UTC(from, 0, 1) && q.time < now && q.depth <= o.MAX_DEPTH && Math.round(q.mag * 10) / 10 >= min));
  const ms = pick(o.FROM, o.MIN_MAG), big = pick(o.BIG_FROM, o.BIG);
  const el = ms.map(q => bodies(q.time).elongation), be = big.map(q => bodies(q.time).elongation);
  const tp = ms.map(q => ({ t: q.time, r: tidePhase(q.lat, q.lon, q.time, o) })).filter(x => x.r);
  const ph = tp.map(x => x.r.phase), cut = Date.UTC(2001, 0, 1);
  const near = (list, c, w) => list.filter(e => Math.abs(norm(e - c + 180) - 180) <= w).length;
  return {
    moon: { ...summary(el), bins: binsOf(el, 8, 22.5), fortnight: summary(el.map(e => 2 * e)) },
    big: { ...summary(be), bins: binsOf(be, 8, 22.5), nearFull: near(be, 180, 22.5), nearNew: near(be, 0, 22.5), fortnight: summary(be.map(e => 2 * e)) },
    tide: { ...summary(ph), bins: binsOf(ph, 12, 180), nearHigh: near(ph, 0, 30),
      halves: [summary(tp.filter(x => x.t < cut).map(x => x.r.phase)), summary(tp.filter(x => x.t >= cut).map(x => x.r.phase))] }
  };
}
