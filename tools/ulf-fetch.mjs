// Fetching the nightly ULF numbers (js/analysis/ulf.js) from the USGS observatories' 1-second data, and Kp from GFZ
// Potsdam, for the daily job (tools/build-history.mjs) and the backtest (tools/backtest-ulf.mjs).
import { ULF, nightWindow, nightValue, scoreNights, nearQuakes } from '../js/analysis/ulf.js';

const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';
async function get(url, timeout = 120000) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(timeout) }); if (r.ok) return await r.json(); if (r.status === 400) return null; } catch { /* retry */ }
    await new Promise(res => setTimeout(res, 4000 * (i + 1)));
  }
  return undefined;   // the service didn't answer (null: it answered "no data")
}
// One night at one station: {day, h, z, zh} with zh null when the data is missing or too gappy; undefined when USGS
// didn't answer (try again later).
export async function fetchNight(st, day, o = ULF) {
  const [a, b] = nightWindow(st.lon, day, o);
  const j = await get(`https://geomag.usgs.gov/ws/data/?id=${st.code}&type=variation&elements=H,Z&sampling_period=1&starttime=${iso(a)}&endtime=${iso(b - 1000)}&format=json`);
  if (j === undefined) return undefined;
  const v = Object.fromEntries((j?.values || []).map(x => [x.id, x.values]));
  const r = v.H && v.Z ? nightValue(v.H, v.Z, o) : null;
  return { day, ...(r ? { h: +r.h.toPrecision(4), z: +r.z.toPrecision(4), zh: +r.zh.toPrecision(4) } : { zh: null }) };
}
// Kp (GFZ Potsdam, the official index) from..to: Map(3-hour slot -> Kp)
export async function fetchKp(from, to) {
  const kp = new Map();
  for (let a = from; a < to; a += 365 * 864e5) {
    const g = await get(`https://kp.gfz.de/app/json/?start=${iso(a)}&end=${iso(Math.min(to, a + 365 * 864e5))}&index=Kp`);
    (g?.datetime || []).forEach((t, i) => kp.set(Math.floor(Date.parse(t) / (3 * 3600e3)), g.Kp[i]));
  }
  return kp;
}
// the highest Kp during a station's night window
export function nightKp(kp, st, day, o = ULF) {
  const [a, b] = nightWindow(st.lon, day, o), S = 3 * 3600e3;
  let m = null;
  for (let s = Math.floor(a / S); s * S < b; s++) { const v = kp.get(s); if (v != null && (m === null || v > m)) m = v; }
  return m;
}
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

// The daily file (daily/<day>/ulf.json.gz): each station's last DAYS nights scored (with the 30 quiet nights before them
// as the baseline), and what followed each anomalous night. prev: yesterday's file, whose nights are kept, so each day
// fetches only the new night (and retries the ones USGS didn't answer).
export const ULF_DAYS = 120;
export async function buildUlf(now, prev, quakes, o = ULF) {
  const DAY = 864e5, last = Math.floor(now / DAY) * DAY - DAY, from = last - (ULF_DAYS + 75) * DAY;
  const kp = await fetchKp(from - DAY, now);
  if (!kp.size) return null;
  const old = new Map((prev?.stations || []).map(s => [s.code, new Map(s.nights.map(n => [n[0], n]))]));
  let fetched = 0, failed = 0;
  const stations = [];
  for (const st of o.STATIONS) {
    const have = old.get(st.code) || new Map(), days = [];
    for (let d = from; d <= last; d += DAY) {
      const [, b] = nightWindow(st.lon, d, o);
      // new nights, and recent ones that had no data yet (USGS's 1-second data can arrive late)
      if (b <= now && (!have.has(d) || (have.get(d)[1] == null && d > last - 7 * DAY))) days.push(d);
    }
    const got = await pool(days, 4, async (d) => { const r = await fetchNight(st, d, o); fetched++; if (r === undefined) failed++; return r; });
    for (const r of got) if (r) have.set(r.day, [r.day, r.zh, r.h ?? null, r.z ?? null]);
    const nights = [...have.values()].filter(n => n[0] >= from && n[1]).map(n => ({ day: n[0], zh: n[1], h: n[2], z: n[3], kp: nightKp(kp, st, n[0], o) }));
    const scored = scoreNights(nights, o), q = nearQuakes(st, quakes, o).filter(x => x.time >= from);
    const keep = scored.filter(n => n.day > last - ULF_DAYS * DAY);
    stations.push({
      ...st,
      // [day, Z/H, H power, Z power, Kp, score (null: not scored), anomalous]; nights with no data are [day, null]
      nights: [...have.values()].filter(n => n[0] >= from).sort((a, b) => a[0] - b[0]).map(n => {
        const s = scored.find(x => x.day === n[0]);
        return s ? [n[0], n[1], n[2], n[3], s.kp, s.score === null ? null : +s.score.toFixed(2), s.anomaly ? 1 : 0] : [n[0], null];
      }),
      quakes: q.filter(x => x.time > last - ULF_DAYS * DAY).map(x => [x.time, +x.mag.toFixed(1), Math.round(x.depth)]),
      anomalies: keep.filter(n => n.anomaly).length
    });
  }
  return { stations, fetched, failed };
}
