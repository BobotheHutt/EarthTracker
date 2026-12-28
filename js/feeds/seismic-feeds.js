import { CONFIG } from '../config.js';
import { fetchJson, isFresh, depthKm } from '../util.js';
import { decodeMiniSeed } from './miniseed.js';
import { fetchNationalQuakes } from './national-quakes.js';

const GEONET_QUAKES = "https://api.geonet.org.nz/quake?MMI=-1";
const emscHost = "www.seismicportal." + "eu";

const ingvHost = "webservices.ingv." + "it";

// Quakes from these catalogues, every size, last 24 hours, in this order of preference:
//   USGS     the US networks, plus M4.5+ (and some smaller) worldwide
//   INGV     Italy's national network (many small quakes EMSC doesn't pass on)
//   IMO      Iceland, then GeoNet (New Zealand), RéNaSS (France), SED (Switzerland), KNMI (Netherlands), BGS (UK) and
//            NRCan (Canada), JMA (Japan), NOA (Greece), SSN (Mexico) and NCS (India): national networks, see national-quakes.js
//   EMSC     Europe and the rest of the world (Turkey's AFAD among others)
// Several catalogues often list the same quake. Records from DIFFERENT catalogues are the same quake when they are within 30 s,
// 50 km and one magnitude unit of each other (the magnitude check stops an M2.5 being dropped as a copy of a nearby M0.5).
// The first catalogue in the order above that lists it wins: USGS first (its record carries the tsunami flag, PAGER level and
// felt reports), then the national networks for their own country, and EMSC fills in everything else. Records from the same
// catalogue are never merged: two quakes seconds apart in a swarm are two quakes.
const SAME_MS = 30000, SAME_KM = 50, SAME_MAG = 1;

// Every catalogue is fetched at once, and the merged list is handed to onUpdate as they arrive: first as soon as USGS or EMSC
// is in (about a second), then at most once a second as the others come in, so a slow agency (Greece's NOA can take 40 s)
// only delays its own quakes. Each update re-merges every list received so far in the fixed order of preference, so the
// result never depends on which agency answered first. Resolves with the final merged list (onUpdate isn't called for it).
//
// The page refreshes every minute, but the last 24 hours of USGS, EMSC and INGV (every size) are a few megabytes, too much to
// download every minute on a phone. So the full day is fetched on the first load and every FULL_EVERY_MS after that (which
// also picks up revised magnitudes and deleted quakes); in between only the last hour is fetched and merged in by id. A
// catalogue that fails keeps its last good list (quakes older than 24 hours drop off). GeoNet's list is small and the
// national lists have their own 5-minute cache (national-quakes.js), so those are unchanged.
const NATIONAL = ['iceland', 'france', 'switzerland', 'netherlands', 'uk', 'canada', 'japan', 'greece', 'mexico', 'india'];
const SLOTS = ['USGS', 'INGV', 'iceland', 'GeoNet', ...NATIONAL.filter(k => k !== 'iceland'), 'EMSC'];
const UPDATE_EVERY_MS = 1000, FULL_EVERY_MS = 15 * 60e3, DAY_MS = 86400000, HOUR_MS = 3600e3;
const store = { USGS: null, INGV: null, GeoNet: null, EMSC: null };   // name -> Map(id -> quake), the last good list
let lastFull = 0;

const parseUsgs = (json) => (json?.features || []).map(eq => {
  const [lon, lat, depth] = eq.geometry.coordinates;
  return {
    id: eq.id, mag: eq.properties.mag, place: eq.properties.place, time: eq.properties.time, url: eq.properties.url,
    felt: eq.properties.felt || 0, tsunami: eq.properties.tsunami || 0, alert: eq.properties.alert || 'none',
    magType: eq.properties.magType || 'ml', source: 'USGS',
    type: eq.properties.type || 'earthquake',   // USGS also lists quarry blasts and explosions; the clustering skips them
    oaf: String(eq.properties.types || '').includes(',oaf,'),   // USGS has published an aftershock forecast for it
    lat, lon, depth: depthKm(depth)
  };
});
// INGV sends its times in UTC without a "Z"
const parseIngv = (json) => (json?.features || []).map(f => {
  const p = f.properties || {}, [lon, lat, depth] = f.geometry?.coordinates || [];
  const t = String(p.time || '');
  return {
    id: `ingv-${p.eventId}`, mag: Number(p.mag), place: p.place ? `${p.place}, Italy` : 'Italy',
    time: Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t + 'Z'),
    url: `https://terremoti.ingv.it/event/${encodeURIComponent(p.eventId)}`, magType: p.magType || 'ml', source: 'INGV',
    type: p.type === 'earthquake' || !p.type ? 'earthquake' : p.type, lat, lon, depth: depthKm(depth)
  };
});
// New Zealand's own network records small quakes USGS and EMSC leave out, including ones below M1. Optional: if it is down, nothing else changes.
const parseGeoNet = (json) => (json?.features || []).map(f => {
  const p = f.properties || {}, [lon, lat] = f.geometry?.coordinates || [];
  return {
    id: `geonet-${p.publicID}`, mag: Math.round(Number(p.magnitude) * 10) / 10,
    place: p.locality ? `${p.locality}, New Zealand` : 'New Zealand', time: new Date(p.time).getTime(),
    url: `https://www.geonet.org.nz/earthquake/${encodeURIComponent(p.publicID)}`, magType: 'ml', source: 'GeoNet',
    lat, lon, depth: depthKm(p.depth)
  };
});
const parseEmsc = (json) => (json?.features || []).map(eq => {
  const [lon, lat, depth] = eq.geometry.coordinates;
  const timeMs = new Date(eq.properties.time).getTime();
  return {
    id: `emsc-${eq.properties.unid || eq.id || timeMs}`, mag: parseFloat(eq.properties.mag),
    place: eq.properties.flynn_region || 'Unknown region', time: timeMs,
    url: `https://www.seismicportal.eu/eventdetails.html?unid=${eq.properties.unid}`, magType: eq.properties.magtype || 'm', source: 'EMSC',
    lat, lon, depth: depthKm(eq.properties.depth ?? (depth == null ? null : -depth))   // EMSC's coordinates give height, so a depth is negative there
  };
});

// The URL for a catalogue: the whole last day, or (quick) just the last hour
function catalogueUrl(name, quick) {
  const startIso = new Date(Date.now() - (quick ? HOUR_MS : DAY_MS)).toISOString().slice(0, 19);
  if (name === 'USGS') return quick ? CONFIG.apis.usgsFeed.replace('all_day', 'all_hour') : CONFIG.apis.usgsFeed;
  if (name === 'INGV') return `https://${ingvHost}/fdsnws/event/1/query?format=geojson&limit=3000&starttime=${startIso}`;
  if (name === 'EMSC') return `https://${emscHost}/fdsnws/event/1/query?format=json&limit=3000&start=${startIso}`;
  return GEONET_QUAKES;
}

export async function fetchUSGSData(onUpdate) {
  const now = Date.now();
  const full = !isFresh(lastFull, FULL_EVERY_MS);
  const quake = (o) => ({ felt: 0, tsunami: 0, alert: 'none', type: 'earthquake', ...o, ageSec: Math.max(0, (now - o.time) / 1000) });
  const ok = (q) => Number.isFinite(q.mag) && Number.isFinite(q.time) && Number.isFinite(q.lat) && Number.isFinite(q.lon) && now - q.time <= DAY_MS;

  const lists = SLOTS.map(() => []);   // one list per catalogue, in priority order; empty until it arrives
  let shown = false, timer = null, done = false;
  const merged = () => mergeCatalogues(lists.map(l => l.map(q => ({ ...q }))));   // copies: a list may be merged several times
  const update = () => { timer = null; if (!done && onUpdate) { shown = true; onUpdate(merged()); } };
  const put = (slot, list) => {
    lists[SLOTS.indexOf(slot)] = list;
    if (done || !onUpdate || !list.length) return;
    if (!shown && (slot === 'USGS' || slot === 'EMSC')) update();
    else if (shown && !timer) timer = setTimeout(update, UPDATE_EVERY_MS);
  };
  // the stored list, less anything now older than a day, with ages brought up to date
  const fromStore = (name) => [...(store[name]?.values() || [])].filter(ok).map(q => ({ ...q, ageSec: Math.max(0, (now - q.time) / 1000) }));

  const load = (name, parse, keep) => {
    // GeoNet's list is small: always fetched whole. The others: the whole day when due (or never loaded), else the last hour.
    const quick = name !== 'GeoNet' && !full && store[name];
    return fetchJson(catalogueUrl(name, quick)).then(json => {
      const got = parse(json).map(quake).filter(keep);
      const map = quick ? store[name] : new Map();
      for (const q of got) map.set(q.id, q);
      store[name] = map;
    }).finally(() => put(name, fromStore(name)));
  };
  const finite = (q) => Number.isFinite(q.mag) && Number.isFinite(q.time);
  const jobs = [
    load('USGS', parseUsgs, q => Number.isFinite(q.mag)),
    load('INGV', parseIngv, ok),
    load('GeoNet', parseGeoNet, ok),
    load('EMSC', parseEmsc, finite),
    fetchNationalQuakes((key, list) => put(key, list.filter(ok)))
  ];
  if (full) lastFull = now;

  await Promise.allSettled(jobs);
  done = true; clearTimeout(timer);
  if (!store.USGS && !store.EMSC) throw new Error('USGS and EMSC feeds both unavailable');
  return merged();
}

// Keeps every quake of the first list, then each later list's quakes that no earlier catalogue already has.
// Each kept quake carries `cats`: every catalogue that listed it, with that catalogue's own magnitude, e.g. {USGS: 4.4, JMA: 4.6}.
// The hot-zone test counts each catalogue against its own normal rate, so it needs to know who listed what (hot-zones.js).
export function mergeCatalogues(lists) {
  const kept = [];            // sorted by time, for a quick look at the neighbours in time
  const at = (t) => { let lo = 0, hi = kept.length; while (lo < hi) { const m = (lo + hi) >> 1; if (kept[m].time < t) lo = m + 1; else hi = m; } return lo; };
  lists.forEach((list, src) => {
    const add = [];
    for (const q of list) {
      let dup = false;
      for (let i = at(q.time - SAME_MS); i < kept.length && kept[i].time <= q.time + SAME_MS; i++) {
        const k = kept[i];
        if (k._src !== src && Math.abs(k.mag - q.mag) < SAME_MAG && calculateDistance(k.lat, k.lon, q.lat, q.lon) < SAME_KM) {
          dup = true;
          if (q.source && !(q.source in k.cats)) k.cats[q.source] = q.mag;
          break;
        }
      }
      if (!dup) add.push(q);
    }
    for (const q of add) {
      Object.defineProperty(q, '_src', { value: src, enumerable: false });
      q.cats = q.source ? { [q.source]: q.mag } : {};
      kept.splice(at(q.time), 0, q);
    }
  });
  const seen = new Set();
  return kept.filter(q => !seen.has(q.id) && seen.add(q.id));
}

// GSN stations tried in order. Coordinates are used to attribute a waveform
// trigger to the right tectonic zone.
const GSN_CANDIDATES = Array.of(
  { net: 'IU', sta: 'ANMO', loc: '00', cha: 'BHZ', lat: 34.946, lon: -106.457 },
  { net: 'IU', sta: 'COR', loc: '00', cha: 'BHZ', lat: 44.586, lon: -123.305 },
  { net: 'IU', sta: 'HRV', loc: '00', cha: 'BHZ', lat: 42.506, lon: -71.558 }
);

// IRIS retired its ascii timeseries service; EarthScope serves miniSEED via FDSN dataselect.
export async function fetchIRISWaveform() {
  const fmt = (ms) => new Date(ms).toISOString().slice(0, 19);
  const end = Date.now() - 60000;       // data lags real time by ~1 min
  const start = end - 600000;           // 10-minute window
  const attempt = async (c) => {
    const url = `${CONFIG.apis.irisDataselect}?net=${c.net}&sta=${c.sta}&loc=${c.loc}&cha=${c.cha}&start=${fmt(start)}&end=${fmt(end)}`;
    // EarthScope can take ~10 s to answer when busy, so allow plenty of time (the other feeds don't wait for this one).
    const res = await fetch(url, { signal: AbortSignal.timeout(35000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${c.sta}`);
    const { samples, sampleRate } = decodeMiniSeed(await res.arrayBuffer());
    if (samples.length < 200 || !sampleRate) throw new Error(`no data ${c.sta}`);

    const mean = samples.reduce((a, v) => a + v, 0) / samples.length;
    const demeaned = samples.map(v => v - mean);

    // Per-second mean |amplitude| envelope: used by the worker for STA/LTA.
    const perSec = Math.max(1, Math.round(sampleRate));
    const envelope = new Array();
    for (let i = 0; i + perSec <= demeaned.length; i += perSec) {
      let sum = 0;
      for (let j = 0; j < perSec; j++) sum += Math.abs(demeaned[i + j]);
      envelope.push(sum / perSec);
    }

    // Chart trace: 150 points, keeping the largest-magnitude sample in each bin so spikes survive.
    const bins = 150;
    const binSize = Math.max(1, Math.floor(demeaned.length / bins));
    const trace = new Array();
    for (let i = 0; i + binSize <= demeaned.length; i += binSize) {
      let peak = demeaned[i];
      for (let j = 1; j < binSize; j++) if (Math.abs(demeaned[i + j]) > Math.abs(peak)) peak = demeaned[i + j];
      trace.push(peak);
    }
    return { station: `${c.net}.${c.sta}`, lat: c.lat, lon: c.lon, samples: trace, envelope };
  };

  // Ask the first station; only if it is slow (8 s) or fails do we also try the next, and so on. This is gentler on
  // EarthScope's free service than asking all three every minute (which can get a visitor rate-limited with a 429).
  let done = false;
  const staggered = (c, i) => new Promise(r => setTimeout(r, i * 8000)).then(() => {
    if (done) throw new Error('not needed');
    return attempt(c);
  });
  try {
    const result = await Promise.any(GSN_CANDIDATES.map(staggered));
    done = true;
    return result;
  } catch {
    done = true;
    return { station: 'GSN', lat: null, lon: null, samples: new Array(), envelope: new Array() };
  }
}

export async function fetchTectonicBoundaries() {
  try {
    return await fetchJson(CONFIG.apis.tectonicPlates, 30000);
  } catch { return null; }
}

export function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
