// Official tsunami messages for the Tsunamis tab: NOAA's two warning centres (through our Worker: worker-lists.js, which sets how often they are read), Japan's
// warnings, advisories and forecasts (JMA) and Indonesia's call on each M5+ quake (BMKG). Each is read at most every
// 2 minutes; one that fails keeps its last answer for up to an hour. Parsing: official-alerts.js (NOAA: worker/index.js).
import { JMA_TSUNAMI, BMKG_M5, parseJmaTsunami, parseBmkg, noaaSeverity } from './official-alerts.js';
import { workerList } from './worker-lists.js';
import { isFresh } from '../util.js';

const EVERY_MS = 2 * 60e3, KEEP_MS = 3600e3, DAY_MS = 86400e3;
const slots = {};

function cached(key, load) {
  const s = slots[key], now = Date.now();
  if (s && isFresh(s.at, EVERY_MS)) return s.promise;
  const p = load().then(v => { slots[key] = { at: Date.now(), ok: Date.now(), promise: Promise.resolve(v) }; return v; })
    .catch(e => {
      console.warn('Official tsunami feed failed:', key, e);
      if (s?.ok && now - s.ok < KEEP_MS) { slots[key] = { ...s, at: now }; return s.promise; }
      delete slots[key]; return [];
    });
  slots[key] = { ...(s || {}), at: now, promise: p };
  return p;
}
const json = (url) => fetch(url, { signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });

// Resolves with a list of messages: {agency, severity, title, place, mag, time, quakeTime, lat, lon, url, note}
export async function loadOfficialTsunami() {
  const now = Date.now();
  const [noaa, jma, bmkg] = await Promise.all([
    cached('noaa', () => workerList('noaa').then(j => (j.bulletins || []).map(b => ({
      agency: `NOAA ${b.center}`, severity: noaaSeverity(b.category), title: `${b.title || b.category}`.replace(/\s+/g, ' ').trim(),
      place: b.region, mag: b.mag, time: b.time, quakeTime: b.time, lat: b.lat, lon: b.lon, url: b.url, note: b.note })))),
    cached('jma', () => json(JMA_TSUNAMI).then(l => parseJmaTsunami(l, Date.now()))),
    cached('bmkg', () => json(BMKG_M5).then(j => parseBmkg(j, Date.now())))
  ]);
  return [...noaa, ...jma, ...bmkg].filter(m => Number.isFinite(m.time) && now - m.time <= DAY_MS);
}
