// A year of history from each catalogue the map shows, for one background per catalogue (build-background.mjs).
// Each loader returns quakes {id, time, lat, lon, mag} (earthquakes only) between start and end. The names match the live
// records' `source` (seismic-feeds.js, national-quakes.js), so the page can count each catalogue against its own past.
//
//   full      the whole year is downloaded each day (the agency serves its history quickly)
//   archive   the agency serves little history, or slowly: we keep our own copy on the data branch (archive/<name>.json) and
//             add to it each day. NOA (Greece) serves a year, but only about 1000 quakes per request and slowly, so its archive
//             is filled backwards a few weeks per run until it covers a year. Iceland's page, Mexico's page and the UK feed only
//             go back days, so those archives grow from the day they were started.
import fs from 'node:fs';
import vm from 'node:vm';
import { fetchCatalog } from './usgs-catalog.mjs';
import { parseFdsnText, parseJmaHypo, parseBgsRss } from '../js/feeds/national-quakes.js';

const DAY = 86400e3, H = 3600e3;
const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
const W = vm.runInThisContext(fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseIceland, ICELAND_PAGE, parseMexico, SSN_PAGE, parseIndia, NCS_PAGE, parseTaiwan, CWA_FEEDS, cwaTime });');
const slim = (q) => ({ id: String(q.id), time: q.time, lat: q.lat, lon: q.lon, mag: q.mag });
const quakesOnly = (list) => list.filter(q => (!q.type || q.type === 'earthquake') && [q.time, q.lat, q.lon, q.mag].every(Number.isFinite)).map(slim);

async function get(url, ms = 180000) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'EarthTracker background builder (github.com/BobotheHutt/EarthTracker)' } });
      if (r.status === 204) return '';
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (i >= 3) throw new Error(`${url}: ${e.message}`);
      await new Promise(res => setTimeout(res, 5000 * i));
    }
  }
}

// FDSN event service, text format, in windows of `days`; a window that comes back full (cap rows) is split in two.
async function fdsn(base, start, end, { days = 30, cap = 0, extra = '', ms } = {}) {
  const out = [];
  const span = async (a, b) => {
    const rows = parseFdsnText(await get(`${base}/query?format=text&starttime=${iso(a)}&endtime=${iso(b)}${extra}`, ms));
    if (cap && rows.length >= cap * 0.98 && b - a > H) { const m = Math.floor((a + b) / 2); await span(a, m); await span(m, b); return; }
    out.push(...rows.filter(q => q.time >= a && q.time < b));
  };
  for (let a = start; a < end; a += days * DAY) await span(a, Math.min(end, a + days * DAY));
  const seen = new Set();
  return quakesOnly(out).filter(q => !seen.has(q.id) && seen.add(q.id));
}

const jstDay = (ms) => new Date(ms + 9 * H).toISOString().slice(0, 10).replace(/-/g, '');
async function jma(start, end) {
  const days = []; for (let t = start; t < end + DAY; t += DAY) days.push(jstDay(t));
  const out = [];
  for (let i = 0; i < days.length; i += 8) {
    const parts = await Promise.all(days.slice(i, i + 8).map(async d => {
      try { const t = await get(`https://www.jma.go.jp/bosai/hypo/data/${d.slice(0, 4)}/${d.slice(4, 6)}/hypo${d}.geojson`, 60000); return t ? parseJmaHypo(JSON.parse(t)) : []; }
      catch (e) { console.log(`  JMA ${d}: ${e.message}`); return null; }
    }));
    for (const p of parts) if (p) out.push(...p);
  }
  return quakesOnly(out).filter(q => q.time >= start && q.time < end).map(q => ({ ...q, id: `jma-${q.id}` }));
}

// name: [kind, loader, the fewest quakes a healthy year has (fewer: something went wrong, keep yesterday's)]
export const SOURCES = {
  USGS: ['full', (s, e) => fetchCatalog(s, e, {}), 50000],
  EMSC: ['full', (s, e) => fdsn('https://www.seismicportal.eu/fdsnws/event/1', s, e, { days: 10, cap: 20000, extra: '&limit=20000' }), 50000],
  INGV: ['full', (s, e) => fdsn('https://webservices.ingv.it/fdsnws/event/1', s, e, { days: 15, cap: 10000, extra: '&limit=10000' }), 5000],
  GeoNet: ['full', (s, e) => fdsn('https://service.geonet.org.nz/fdsnws/event/1', s, e, { days: 15 }), 5000],
  'RéNaSS': ['full', (s, e) => fdsn('https://api.franceseisme.fr/fdsnws/event/1', s, e, { days: 61 }), 3000],
  SED: ['full', (s, e) => fdsn('https://eida.ethz.ch/fdsnws/event/1', s, e, { days: 122 }), 500],
  KNMI: ['full', (s, e) => fdsn('https://rdsa.knmi.nl/fdsnws/event/1', s, e, { days: 366 }), 30],
  NRCan: ['full', (s, e) => fdsn('https://earthquakescanada.nrcan.gc.ca/fdsnws/event/1', s, e, { days: 122 }), 1000],
  JMA: ['full', jma, 50000],
  // NCS's page lists the whole past year (about 3000 quakes); its times are India time, converted by the Worker's parser
  NCS: ['full', async (s, e) => quakesOnly(W.parseIndia(await get(W.NCS_PAGE))).filter(q => q.time >= s && q.time < e).map(q => ({ ...q, id: `in-${q.id}` })), 1000],
  // archives: loader(start, end) fetches what the agency has between start and end
  NOA: ['archive', (s, e) => fdsn('https://eida.gein.noa.gr/fdsnws/event/1', s, e, { days: 4, cap: 1000, ms: 240000 }), 0],
  IMO: ['archive', async () => quakesOnly(W.parseIceland(await get(W.ICELAND_PAGE))).map(q => ({ ...q, id: `imo-${q.id}` })), 0],
  SSN: ['archive', async () => quakesOnly(W.parseMexico(await get(W.SSN_PAGE))).map(q => ({ ...q, id: `mx-${q.id}` })), 0],
  // Taiwan: CWA's felt-quake reports, with the key from the repository secret CWA_KEY (none: left out). Kept as an archive
  // because it isn't known how far back the API serves them; the first run asks for a year.
  CWA: ['archive', async (s, e) => {
    const key = process.env.CWA_KEY;
    if (!key) throw new Error('no CWA_KEY secret');
    const lists = await Promise.all(W.CWA_FEEDS.map(async id => {
      try { return W.parseTaiwan(JSON.parse(await get(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/${id}?Authorization=${encodeURIComponent(key)}&format=JSON&timeFrom=${W.cwaTime(s)}&timeTo=${W.cwaTime(e)}`))); }
      catch (err) { throw new Error(`${id}: ${String(err.message).split(': ').pop()}`); }   // the URL holds the key: leave it out
    }));
    return quakesOnly(lists.flat()).map(q => ({ ...q, id: `tw-${q.id}` }));
  }, 0],
  BGS: ['archive', async () => quakesOnly(parseBgsRss(await get('https://www.earthquakes.bgs.ac.uk/feeds/MhSeismology.xml'))), 0],
};

// Archive files: {source, from, to, events: [[seconds, lat x1000, lon x1000, mag x10, id], ...]}, from..to = the time covered.
export const packArchive = (name, from, to, quakes) => ({ source: name, from, to,
  events: quakes.sort((a, b) => a.time - b.time).map(q => [Math.round(q.time / 1000), Math.round(q.lat * 1000), Math.round(q.lon * 1000), Math.round(q.mag * 10), q.id]) });
export const unpackArchive = (a) => (a?.events || []).map(([t, la, lo, m, id]) => ({ id, time: t * 1000, lat: la / 1000, lon: lo / 1000, mag: m / 10 }));

// Brings an archive up to date: adds what the agency has since `to` (with a day of overlap), and for NOA also goes back from
// `from` towards a year ago until `budgetMs` runs out. Returns the new archive (or the old one if nothing could be fetched).
export async function updateArchive(name, prev, now, budgetMs) {
  const load = SOURCES[name][1], yearAgo = now - 365 * DAY, t0 = Date.now();
  let quakes = unpackArchive(prev), from = prev?.from ?? now, to = prev?.to ?? now;
  const add = (list) => { const ids = new Set(quakes.map(q => q.id)); for (const q of list) if (!ids.has(q.id)) { ids.add(q.id); quakes.push(q); } };
  try {
    const start = prev ? to - DAY : now - (name === 'CWA' ? 365 : 30) * DAY;
    const fresh = await load(start, now);
    add(fresh);
    if (!prev) from = name === 'NOA' ? start : Math.min(now, ...fresh.map(q => q.time));   // a page or feed covers what it listed
    to = now;
  } catch (e) { console.log(`  ${name}: ${e.message}`); if (!prev) return null; }
  if (name === 'NOA') {   // fill backwards, a few days per request, while time allows
    while (from > yearAgo + DAY && Date.now() - t0 < budgetMs) {
      const a = Math.max(yearAgo, from - 14 * DAY);
      try { add(await load(a, from)); from = a; } catch (e) { console.log(`  NOA back-fill: ${e.message}`); break; }
    }
  }
  from = Math.max(from, yearAgo);
  return packArchive(name, from, to, quakes.filter(q => q.time >= from && q.time < to));
}
