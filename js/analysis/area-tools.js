// "Analyze an area" (Research, js/map/area-layer.js): the standard plots for the quakes of one area, and the data to
// download. Pure functions, so they can be tested (tools/test-history.mjs).
//   box: {s, n, w, span}: latitudes s..n, longitudes from w eastward for span degrees (crossing the date line is fine)
//   rows: [{time, lat, lon, depth, mag, id?, place?, magType?}] sorted by time

export const AREA = {
  DM: 0.1,                 // magnitudes are given to 0.1
  MC_CORR: 0.2,            // maximum-curvature completeness, plus the usual 0.2 (Woessner and Wiemer 2005)
  OMORI_FROM_D: 0.01,      // the decay fit starts 15 minutes after the mainshock (earlier ones are missed in the catalogue)
  OMORI_DAYS: 365,
  USGS_LIMIT: 20000,       // USGS answers at most this many quakes per request
  USGS_MAX: 100000         // and we stop splitting the request beyond this many in all
};
const DAY = 86400e3;
// (no Math.max(...list): it fails beyond about 100,000 numbers)
export const maxOf = (a) => { let m = -Infinity; for (const v of a) if (v > m) m = v; return m; };
const minOf = (a) => { let m = Infinity; for (const v of a) if (v < m) m = v; return m; };
const norm = (lon) => ((lon + 180) % 360 + 360) % 360 - 180;
export const boxOf = (s, n, w, e) => {
  const span = Math.min(360, Math.max(0, e - w));
  return { s: Math.max(-90, Math.min(s, n)), n: Math.min(90, Math.max(s, n)), w: span >= 360 ? -180 : norm(w), span };
};
export const inBox = (box, lat, lon) => lat >= box.s && lat <= box.n && (box.span >= 360 || ((lon - box.w) % 360 + 360) % 360 <= box.span);

// The quakes of one area from columns {n, time, lat, lon, depth?, mag} (any number of them), filtered: {from, to (ms),
// minMag, maxMag, minDepth, maxDepth}. Returns rows sorted by time.
export function select(sets, box, f = {}) {
  const rows = [];
  for (const d of sets) {
    if (!d) continue;
    for (let i = 0; i < d.n; i++) {
      const t = d.time[i], m = Math.round(d.mag[i] * 10) / 10, z = d.depth ? d.depth[i] : NaN;
      if (f.from != null && t < f.from) continue;
      if (f.to != null && t >= f.to) continue;
      if (f.minMag != null && m < f.minMag - 1e-9) continue;
      if (f.maxMag != null && m > f.maxMag + 1e-9) continue;
      if (f.minDepth != null && !(z >= f.minDepth)) continue;
      if (f.maxDepth != null && !(z <= f.maxDepth)) continue;
      if (!inBox(box, d.lat[i], d.lon[i])) continue;
      rows.push({ time: t, lat: d.lat[i], lon: d.lon[i], depth: z, mag: m, ...(d.extra ? d.extra[i] : {}) });
    }
  }
  return rows.sort((a, b) => a.time - b.time);
}

// cumulative count over time: [[time, n]]
export const cumulative = (rows) => rows.map((r, i) => [r.time, i + 1]);

// Size distribution (Gutenberg-Richter): per 0.1 bin the count and the count at or above it; Mc by maximum curvature
// (+0.2); b by Aki-Utsu (with Utsu's half-bin correction) above Mc, its error by Shi and Bolt (1982); a from N(>=Mc).
export function fmd(mags, o = AREA) {
  const r = mags.map(m => Math.round(m / o.DM)).filter(Number.isFinite);
  if (!r.length) return null;
  const lo = minOf(r), hi = maxOf(r), inc = new Array(hi - lo + 1).fill(0);
  for (const k of r) inc[k - lo]++;
  const bins = inc.map((c, i) => ({ m: +((lo + i) * o.DM).toFixed(1), n: c, cum: 0 }));
  let s = 0; for (let i = bins.length - 1; i >= 0; i--) { s += bins[i].n; bins[i].cum = s; }
  let best = 0; for (let i = 1; i < bins.length; i++) if (bins[i].n > bins[best].n) best = i;
  const mc = +(bins[best].m + o.MC_CORR).toFixed(1);
  const above = mags.map(m => Math.round(m * 10) / 10).filter(m => m >= mc - 1e-9), n = above.length;
  let b = null, sb = null, a = null;
  if (n >= 2) {
    const mean = above.reduce((x, y) => x + y, 0) / n;
    b = Math.LOG10E / (mean - (mc - o.DM / 2));
    sb = 2.3 * b * b * Math.sqrt(above.reduce((x, y) => x + (y - mean) ** 2, 0) / (n * (n - 1)));
    a = Math.log10(n) + b * mc;
  }
  return { bins, mc, n, b, sb, a };
}

// depth histogram: [{from, to, n}] in steps of `step` km, down to the deepest quake
export function depthHist(rows, step = 10) {
  const z = rows.map(r => r.depth).filter(Number.isFinite);
  if (!z.length) return [];
  const top = Math.max(step, Math.ceil(maxOf(z) / step) * step), out = [];
  for (let d = 0; d < top; d += step) out.push({ from: d, to: d + step, n: 0 });
  for (const v of z) out[Math.min(out.length - 1, Math.max(0, Math.floor(v / step)))].n++;
  return out;
}

// Aftershock decay (modified Omori law, rate K / (t + c)^p) fitted by maximum likelihood (Ogata 1983) to the times
// (days after the mainshock) between S and T. Returns {K, c, p, n} or null with fewer than 10 quakes.
export function omoriFit(days, S, T) {
  const t = days.filter(x => x >= S && x <= T);
  const n = t.length;
  if (n < 10) return null;
  const A = (c, p) => (Math.abs(p - 1) < 1e-9 ? Math.log((T + c) / (S + c)) : ((T + c) ** (1 - p) - (S + c) ** (1 - p)) / (1 - p));
  const ll = (c, p) => { let s = 0; for (const x of t) s += Math.log(x + c); const a = A(c, p); return n * Math.log(n / a) - p * s - n; };
  let best = { v: -Infinity };
  // a coarse grid, then a finer one around the best point
  for (let lc = -3; lc <= 0.5; lc += 0.1) for (let p = 0.3; p <= 2.5; p += 0.02) { const v = ll(10 ** lc, p); if (v > best.v) best = { v, lc, p }; }
  const g = best;
  for (let lc = g.lc - 0.1; lc <= g.lc + 0.1; lc += 0.01) for (let p = g.p - 0.02; p <= g.p + 0.02; p += 0.002) { const v = ll(10 ** lc, p); if (v > best.v) best = { v, lc, p }; }
  const c = 10 ** best.lc, p = best.p;
  return { K: n / A(c, p), c, p, n };
}
// the aftershock rate per day in log-spaced bins of time after the mainshock: [{t (middle), rate, n}]
export function omoriRates(days, S, T, perDecade = 5) {
  const out = [];
  for (let e = Math.log10(S); e < Math.log10(T) - 1e-9; e += 1 / perDecade) {
    const a = 10 ** e, b = Math.min(T, 10 ** (e + 1 / perDecade)), n = days.filter(x => x >= a && x < b).length;
    out.push({ t: Math.sqrt(a * b), rate: n / (b - a), n });
  }
  return out;
}
// the aftershocks of a mainshock in the rows: days after it, for quakes after it in the area (any size kept)
export const afterDays = (rows, main, T) => rows.filter(r => r.time > main.time && r.time <= main.time + T * DAY && r !== main).map(r => (r.time - main.time) / DAY);

// downloads
const iso = (t) => new Date(t).toISOString();
const csvField = (v) => (v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function toCsv(rows) {
  const head = ['time', 'latitude', 'longitude', 'depth_km', 'mag', 'magType', 'place', 'id'];
  return [head.join(','), ...rows.map(r => [iso(r.time), r.lat.toFixed(4), r.lon.toFixed(4), Number.isFinite(r.depth) ? r.depth.toFixed(1) : '', r.mag.toFixed(1), r.magType, r.place, r.id].map(csvField).join(','))].join('\n') + '\n';
}
export function toGeoJson(rows) {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: rows.map(r => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [+r.lon.toFixed(4), +r.lat.toFixed(4), Number.isFinite(r.depth) ? +r.depth.toFixed(1) : null] },
      properties: { time: iso(r.time), mag: +r.mag.toFixed(1), ...(r.magType ? { magType: r.magType } : {}), ...(r.place ? { place: r.place } : {}), ...(r.id ? { id: r.id } : {}) } }))
  });
}

// Smaller quakes from USGS for a box: the requests to make (the box split at the date line, the time range split until
// each request holds at most USGS_LIMIT). count(params) -> number of quakes. Returns [{params}] or {tooMany: n}.
export async function planUsgs(box, from, to, minMag, count, o = AREA) {
  const lons = box.span >= 360 ? [[-180, 180]] : box.w + box.span <= 180 ? [[box.w, box.w + box.span]] : [[box.w, 180], [-180, box.w + box.span - 360]];
  const out = [];
  let total = 0;
  const split = async (lon, a, b, depth) => {
    const params = { minlatitude: box.s, maxlatitude: box.n, minlongitude: lon[0], maxlongitude: lon[1], starttime: iso(a), endtime: iso(b), minmagnitude: minMag };
    const n = await count(params);
    if (n > o.USGS_MAX) { total = n; throw Object.assign(new Error('too many'), { tooMany: true }); }
    if (n <= o.USGS_LIMIT || depth > 12 || b - a < DAY) { total += n; if (total > o.USGS_MAX) throw Object.assign(new Error('too many'), { tooMany: true }); if (n) out.push(params); return; }
    const mid = a + Math.floor((b - a) / 2);
    await split(lon, a, mid, depth + 1); await split(lon, mid, b, depth + 1);
  };
  try { for (const lon of lons) await split(lon, from, to, 0); } catch (e) { if (e.tooMany) return { tooMany: total }; throw e; }
  return out;
}
