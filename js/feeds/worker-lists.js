// The lists the page reads from our Cloudflare Worker on a timer: Iceland's, Mexico's and India's quakes (national-quakes.js)
// and NOAA's tsunami bulletins (tsunami-official.js), fetched together in ONE request to GET /lists every 2 minutes. They
// used to be four requests on separate timers (about 66 an hour for each open tab); this is 30 an hour, and nothing is read
// less often than before (NOAA was every 2 minutes, the three quake lists every 5).
// If the Worker doesn't have /lists yet (an older copy of worker/index.js), the four separate routes are used, as before.
// A failed fetch keeps the last good answer for up to an hour.
import { fetchJson } from '../util.js';

const host = 'api.earthtracker.' + 'net';
// The page refreshes once a minute, and a cache that expires exactly 2 minutes after it was filled is often still a few
// milliseconds short of that at the second refresh, which makes "every 2 minutes" every 3. The 15-second margin prevents that.
export const LISTS_EVERY_MS = 2 * 60e3 - 15e3;
const KEEP_MS = 3600e3;
let slot = null, combined = true;

async function fetchLists() {
  if (combined) {
    try { return await fetchJson(`https://${host}/lists`); }
    catch (e) { if (!/HTTP 404/.test(String(e.message))) throw e; combined = false; }   // no /lists on this Worker yet
  }
  const part = (path) => fetchJson(`https://${host}${path}`).then(j => ({ ...j, status: 200 }), e => ({ error: String(e.message || e), status: 502 }));
  const [iceland, mexico, india, noaa] = await Promise.all(['/iceland', '/mexico', '/india', '/tsunami-noaa'].map(part));
  return { iceland, mexico, india, noaa };
}

// Resolves with { iceland, mexico, india, noaa }, each the answer its own route gives plus `status`.
export function loadWorkerLists() {
  const now = Date.now();
  if (slot && now - slot.at < LISTS_EVERY_MS) return slot.promise;
  const prev = slot;
  const promise = fetchLists()
    .then(v => { slot.ok = Date.now(); slot.last = v; return v; })
    .catch(e => {
      if (prev?.last && now - prev.ok < KEEP_MS) return prev.last;
      slot = null; throw e;
    });
  slot = { ...(prev || {}), at: now, promise };
  return promise;
}

// One part of the answer, or an error if that part failed (so the caller keeps its last good copy).
export async function workerList(name) {
  const part = (await loadWorkerLists())[name];
  if (!part || part.status >= 400) throw new Error(`${name}: ${part?.error || `HTTP ${part?.status}`}`);
  return part;
}
