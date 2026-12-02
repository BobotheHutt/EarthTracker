import { parseDart, analyseBuoy } from '../analysis/tide.js';

// Live DART readings. NOAA's server doesn't allow other sites to read it from a browser, so our small
// background service (the Cloudflare Worker) relays the file; the analysis then runs here in your browser.
const apiHost = "api.earthtracker." + "net";
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

export function loadBuoy(id) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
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
