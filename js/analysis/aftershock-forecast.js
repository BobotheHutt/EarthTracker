// Official USGS aftershock forecasts (the "oaf" product in the USGS catalogue, ComCat), for the quake card and the
// Research view (js/map/aftershock-layer.js). After a notable quake in or near the US, USGS publishes the chance of
// aftershocks of M3+, M4+ ... M7+ within a circle around it over the next day, week, month and year, from an Omori-type
// model (Reasenberg-Jones, or ETAS for the biggest ones) fitted to that sequence's own aftershocks, and updates it as the
// sequence goes on. This file reads those products and scores them: for each quake, the forecast as first issued (usually
// within 20 minutes), against what then happened inside its circle.
//
// USGS keeps every version of the product (includesuperseded=true); older ones carry the forecast inline, newer ones as a
// forecast.json link. Each forecast names the smallest size its catalogue reliably records (Mcat, or Mc for ETAS); only
// the sizes at or above it are scored, so a forecast is never marked wrong for small quakes the catalogue misses. The two
// earliest generic forecasts carry no circle; those get USGS's usual one (at least 10 km, else the rupture length).

export const OAF = {
  SETTLE_D: 3,                                     // days after a window ends before it is scored (catalogue updates)
  GROUPS: [0, 0.02, 0.1, 0.3, 0.7, 0.98, 1.0001],   // stated chance groups for the "when USGS said x%" table
  WINDOWS: ['1 Day', '1 Week', '1 Month', '1 Year']
};
const DAY = 86400e3;
const km = (lat1, lon1, lat2, lon2) => {
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
};
export const oafKm = km;

// the forecast.json of one product version: inline (older versions) or a link to fetch
export function versionContent(p) {
  const c = p?.contents && typeof p.contents === 'object' ? (p.contents['forecast.json'] || p.contents['']) : null;
  if (!c) return null;
  if (typeof c.bytes === 'string') { try { return { fc: JSON.parse(c.bytes) }; } catch { return null; } }
  return c.url ? { url: c.url } : null;
}
// all versions of an event's oaf product, oldest first (event: the ComCat event GeoJSON)
export const oafVersions = (event) => (event?.properties?.products?.oaf || []).filter(p => p.status !== 'DELETE')
  .slice().sort((a, b) => a.updateTime - b.updateTime);

// the circle the forecast counts aftershocks in
export function oafRegion(fc, ev) {
  const p = fc?.model?.parameters || {};
  if (Number.isFinite(p.regionRadius) && Number.isFinite(p.regionCenterLat)) return { lat: p.regionCenterLat, lon: p.regionCenterLon, r: p.regionRadius, given: true };
  const m = Number.isFinite(p.magMain) ? p.magMain : ev.mag;
  return { lat: ev.lat, lon: ev.lon, r: Math.max(10, Math.round(10 ** (-2.44 + 0.59 * m))), given: false };   // Wells & Coppersmith rupture length
}
// the smallest size the forecast's catalogue reliably records
export function completeAt(fc) {
  const p = fc?.model?.parameters || {};
  return Number.isFinite(p.Mcat) ? p.Mcat : Number.isFinite(p.Mc) ? p.Mc : 3;
}
// The forecast in a small form: {created, expires, model, a, p, region, mc, windows: [{label, from, to, bins: [[m, prob,
// low, high, median]]}]} (low/high: the 95% range of the number of aftershocks; median may be missing on older ones).
export function compactForecast(fc, ev) {
  const P = fc.model?.parameters || {};
  return {
    created: fc.creationTime, expires: fc.expireTime ?? null, model: /ETAS|Epidemic/i.test(fc.model?.name || '') ? 'ETAS' : /Generic/i.test(fc.model?.name || '') ? 'generic' : 'RJ',
    p: Number.isFinite(P.p) ? P.p : null, region: oafRegion(fc, ev), mc: completeAt(fc),
    windows: (fc.forecast || []).map(w => ({
      label: w.label, from: w.timeStart, to: w.timeEnd,
      bins: (w.bins || []).map(b => [b.magnitude, b.probability, b.p95minimum ?? null, b.p95maximum ?? null, b.median ?? null])
    }))
  };
}
// The aftershocks the forecast is scored on: rows [time, mag, lat, lon] of the quakes in its circle (any order, the
// mainshock left out by its id upstream). Returns per window and scored size the count, or null while the window is open.
export function outcome(f, quakes, now, o = OAF) {
  const r = f.region, inside = quakes.filter(q => km(r.lat, r.lon, q[2], q[3]) <= r.r);
  return f.windows.map(w => {
    if (w.to + o.SETTLE_D * DAY > now) return null;
    const inWin = inside.filter(q => q[0] >= w.from && q[0] < w.to);
    return w.bins.map(([m]) => (m >= f.mc - 0.01 ? inWin.filter(q => Math.round(q[1] * 10) / 10 >= m - 1e-9).length : null));
  });
}
// The score over many forecasts: items [{f, counts}] (counts from outcome()). Each scored window and size is one yes/no
// question ("at least one M4+ in the next week?"); windows and sizes of one forecast overlap, so they aren't independent.
export function scoreForecasts(items, o = OAF) {
  const rows = [];
  const inRange = { n: 0, inside: 0, above: 0, below: 0 };
  for (const { f, counts } of items) {
    if (!counts) continue;
    f.windows.forEach((w, wi) => {
      const c = counts[wi]; if (!c) return;
      w.bins.forEach(([m, p, lo, hi], bi) => {
        if (c[bi] == null || !Number.isFinite(p)) return;
        rows.push({ w: w.label, m, p, hit: c[bi] > 0 ? 1 : 0 });
        if (Number.isFinite(lo) && Number.isFinite(hi)) { inRange.n++; if (c[bi] < lo) inRange.below++; else if (c[bi] > hi) inRange.above++; else inRange.inside++; }
      });
    });
  }
  const groups = o.GROUPS.slice(0, -1).map((g, k) => {
    const l = rows.filter(r => r.p >= g && r.p < o.GROUPS[k + 1]);
    return { from: g, to: Math.min(1, o.GROUPS[k + 1]), n: l.length, said: l.length ? l.reduce((a, r) => a + r.p, 0) / l.length : 0, hit: l.reduce((a, r) => a + r.hit, 0) };
  });
  // Brier score, and against a plain rule: the share that happened in the same window and size across all forecasts
  const base = new Map();
  for (const r of rows) { const k = r.w + r.m, b = base.get(k) || { n: 0, hit: 0 }; b.n++; b.hit += r.hit; base.set(k, b); }
  let bs = 0, bsRef = 0;
  for (const r of rows) { const b = base.get(r.w + r.m), ref = b.hit / b.n; bs += (r.p - r.hit) ** 2; bsRef += (ref - r.hit) ** 2; }
  const said = rows.reduce((a, r) => a + r.p, 0), hit = rows.reduce((a, r) => a + r.hit, 0);
  // the M5+ questions, the ones that matter most
  const big = rows.filter(r => r.m >= 5);
  return {
    n: rows.length, said: +said.toFixed(1), hit, brier: rows.length ? +(bs / rows.length).toFixed(4) : null,
    skill: bsRef > 0 ? +(1 - bs / bsRef).toFixed(3) : null,
    groups: groups.map(g => ({ ...g, said: +g.said.toFixed(4) })),
    big: { n: big.length, said: +big.reduce((a, r) => a + r.p, 0).toFixed(1), hit: big.reduce((a, r) => a + r.hit, 0) },
    range: inRange
  };
}
