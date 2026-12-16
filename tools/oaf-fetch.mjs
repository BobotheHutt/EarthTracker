// Fetching the official USGS aftershock forecasts (js/analysis/aftershock-forecast.js) and what followed them, for the
// daily job (tools/build-history.mjs) and the backtest (tools/backtest-aftershock.mjs). All from earthquake.usgs.gov.
import { OAF, oafVersions, versionContent, compactForecast, outcome, scoreForecasts } from '../js/analysis/aftershock-forecast.js';

const BASE = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const iso = (t) => new Date(t).toISOString().slice(0, 19);
async function get(url, timeout = 300000) {
  for (let i = 0; i < 3; i++) {
    // USGS answers 502 for a very large event (Ridgecrest 2019, 14 MB) when asked for it compressed
    try { const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: i ? { 'accept-encoding': 'identity' } : {} }); if (r.ok) return await r.json(); if (r.status === 404 || r.status === 400) return null; } catch { /* retry */ }
    await new Promise(res => setTimeout(res, 3000 * (i + 1)));
  }
  return null;
}
// every quake with a forecast since `from`: [{id, time, mag, place, lat, lon, depth, updated}]
export async function listOafEvents(from, to = Date.now()) {
  const j = await get(`${BASE}?format=geojson&producttype=oaf&starttime=${iso(from)}&endtime=${iso(to)}&orderby=time-asc`);
  if (!j) return null;
  return j.features.map(f => ({ id: f.id, time: f.properties.time, mag: f.properties.mag, place: f.properties.place, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], depth: f.geometry.coordinates[2], updated: f.properties.updated }));
}
// the first forecast issued for a quake, in compact form (null when none can be read)
export async function firstForecast(ev) {
  const j = await get(`${BASE}?eventid=${encodeURIComponent(ev.id)}&format=geojson&includesuperseded=true`, 600000);
  if (!j) return null;
  for (const p of oafVersions(j)) {
    const c = versionContent(p);
    const fc = c?.fc || (c?.url ? await get(c.url) : null);
    if (fc?.forecast?.length) return compactForecast(fc, ev);
  }
  return null;
}
// the quakes inside the forecast's circle from its start to `to` (at most its last window's end), at the smallest scored
// size: rows [time, mag, lat, lon], the mainshock left out
export async function aftershocksOf(ev, f, to) {
  const from = Math.min(...f.windows.map(w => w.from)), end = Math.min(to, Math.max(...f.windows.map(w => w.to)));
  const minMag = Math.max(0, Math.min(...f.windows.flatMap(w => w.bins.map(b => b[0])).filter(m => m >= f.mc - 0.01)) - 0.05);
  if (!Number.isFinite(minMag) || end <= from) return [];
  const j = await get(`${BASE}?format=geojson&starttime=${iso(from)}&endtime=${iso(end)}&latitude=${f.region.lat}&longitude=${f.region.lon}&maxradiuskm=${f.region.r}&minmagnitude=${minMag.toFixed(2)}&orderby=time-asc&limit=20000`);
  if (!j) return null;
  return j.features.filter(q => q.id !== ev.id && Number.isFinite(q.properties.mag))
    .map(q => [q.properties.time, q.properties.mag, q.geometry.coordinates[1], q.geometry.coordinates[0]]);
}
// run jobs a few at a time
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

// The daily file (daily/<day>/oaf.json.gz): every quake with a forecast since 2018, its first forecast and the counts
// that followed it in each finished window, and the score. prev: yesterday's file, whose first forecasts and finished
// counts are kept (they don't change), so each day only new quakes and newly finished windows are fetched.
export const OAF_FROM = Date.UTC(2018, 0, 1);
const done = (f, now) => f.windows.filter(w => w.to + OAF.SETTLE_D * 864e5 <= now).length;
export async function buildOaf(now, prev) {
  const list = await listOafEvents(OAF_FROM, now);
  if (!list) return null;
  const old = new Map((prev?.events || []).map(e => [e.id, e]));
  let fetched = 0, queried = 0;
  const events = await pool(list, 4, async (ev) => {
    const o = old.get(ev.id);
    const f = o?.f || (fetched++, await firstForecast(ev));
    if (!f) return null;
    let counts = o?.f && o.counts && o.scored === done(f, now) ? o.counts : null;
    if (!counts && done(f, now)) {
      queried++;
      const q = await aftershocksOf(ev, f, now);
      counts = q ? outcome(f, q, now) : null;
    }
    return { id: ev.id, time: ev.time, mag: ev.mag, place: ev.place, lat: ev.lat, lon: ev.lon, f, counts: counts || null, scored: counts ? done(f, now) : 0 };
  });
  const ok = events.filter(Boolean);
  const pick = (fn) => scoreForecasts(ok.filter(fn).map(e => ({ f: e.f, counts: e.counts })));
  const byWindow = (w) => scoreForecasts(ok.map(e => ({ f: { ...e.f, windows: e.f.windows.filter(x => x.label === w) }, counts: e.counts && e.counts.filter((_, i) => e.f.windows[i].label === w) })));
  const california = (e) => /^(ci|nc)/.test(e.id);
  return {
    events: ok,
    score: { all: pick(() => true), california: pick(california), elsewhere: pick(e => !california(e)), windows: Object.fromEntries(OAF.WINDOWS.map(w => [w, byWindow(w)])) },
    fetched, queried
  };
}
