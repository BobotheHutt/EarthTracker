import { parseDart, analyseBuoy } from '../analysis/tide.js';
import { isFresh } from '../util.js';

// Live DART readings. NOAA's server doesn't allow other sites to read it from a browser, so our small
// background service (the Cloudflare Worker) relays the file; the analysis then runs here in your browser.
const apiHost = "api.earthtracker." + "net";
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

export function loadBuoy(id) {
  const hit = cache.get(id);
  if (hit && isFresh(hit.at, CACHE_MS)) return hit.promise;
  const promise = (async () => {
    const res = await fetch(`https://${apiHost}/dart/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = parseDart(await res.text());
    return { analysis: analyseBuoy(data), points: data.t.length };
  })();
  cache.set(id, { at: Date.now(), promise });
  promise.catch(() => cache.delete(id));
  return promise;
}

// All buoys at once: the analysis our GitHub Action publishes every few minutes (see tools/build-buoys.mjs), so every
// map dot has a real status without anyone clicking. Returns null if it is missing or older than 2 hours (the caller then
// falls back to loading buoys one by one through the relay).
const SUMMARY_URL = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data/buoys.json';
const SUMMARY_MS = 4 * 60 * 1000, SUMMARY_MAX_AGE_MS = 2 * 3600 * 1000;
let summary = null;

export function loadBuoySummaries() {
  if (summary && isFresh(summary.at, SUMMARY_MS)) return summary.promise;
  const promise = fetch(SUMMARY_URL + '?t=' + Math.floor(Date.now() / 60000), { signal: AbortSignal.timeout(15000) })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => (j && j.buoys && Date.now() - j.generated < SUMMARY_MAX_AGE_MS ? j : null))
    .catch(() => null);
  summary = { at: Date.now(), promise };
  promise.then(j => { if (!j) summary = null; });
  return promise;
}

// Minute-by-minute checks the Worker runs only for buoys a large shallow quake could be reaching (or that NOAA has in event
// mode). Empty most of the time. Newer than the published file, so the page prefers it when its latest reading is newer.
let live = null;
export function loadBuoyLive() {
  if (live && Date.now() - live.at < 30 * 1000) return live.promise;
  const promise = fetch(`https://${apiHost}/buoys-live`, { signal: AbortSignal.timeout(10000) })
    .then(r => (r.ok ? r.json() : null))
    .then(j => (j && j.buoys && Date.now() - j.generated < 15 * 60 * 1000 ? j : null))
    .catch(() => null);
  live = { at: Date.now(), promise };
  return promise;
}
