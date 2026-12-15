// Small quakes from national networks that the big catalogues (USGS, EMSC) don't pass on. All official agency data:
//   Iceland      Icelandic Met Office: its own earthquake page, relayed by our Cloudflare Worker (/iceland), because the
//                page doesn't let other websites read it and the Met Office's data feed has no coordinates
//   France       RéNaSS / BCSF (mainland France, Mayotte, the French Antilles)
//   Switzerland  Swiss Seismological Service (ETH Zurich)
//   Netherlands  KNMI (including the induced quakes in Groningen)
//   UK           British Geological Survey
//   Canada       Natural Resources Canada
// They change slowly and are small, so they are fetched at most every 5 minutes; if one is down the others still show.
import { fetchJson } from '../util.js';

const SLOW_MS = 5 * 60e3, DAY = 86400e3;
const workerHost = 'api.earthtracker.' + 'net';

// Times without a zone are UTC in all of these catalogues.
const utc = (s) => Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
const kindOf = (t) => (!t || /earthquake|induced|triggered/i.test(t) ? 'earthquake' : t.toLowerCase());
const round1 = (m) => Math.round(m * 10) / 10;

// FDSN "text" format: a #header line naming the columns, then one quake per line, columns separated by |
export function parseFdsnText(text) {
  const lines = String(text || '').split('\n').filter(l => l.trim());
  if (!lines.length || lines[0][0] !== '#') return [];
  const head = lines[0].slice(1).split('|').map(h => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  const [id, t, la, lo, de, mt, ma, pl, ty] = ['eventid', 'time', 'latitude', 'longitude', 'depth/km', 'magtype', 'magnitude', 'eventlocationname', 'eventtype'].map(col);
  const mtype = mt >= 0 ? mt : col('magnitudetype');
  return lines.slice(1).map(l => {
    const c = l.split('|');
    return { id: c[id], time: utc(c[t]), lat: +c[la], lon: +c[lo], depth: Math.abs(+c[de]) || 0, mag: round1(+c[ma]),
      magType: (c[mtype] || 'ml').trim(), place: (c[pl] || '').trim(), type: kindOf(ty >= 0 ? c[ty] : '') };
  }).filter(q => q.id && Number.isFinite(q.time) && Number.isFinite(q.lat) && Number.isFinite(q.lon) && Number.isFinite(q.mag));
}

// The British Geological Survey's RSS feed: "Origin date/time: ...; Location: ...; Lat/long: ...; Depth: 8 km; Magnitude: 1.6"
export function parseBgsRss(xml) {
  return String(xml || '').split('<item>').slice(1).map(item => {
    const desc = (item.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '';
    const field = (name) => ((desc.match(new RegExp(`${name}:\\s*([^;<]+)`)) || [])[1] || '').trim();
    const link = ((item.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
    const [lat, lon] = field('Lat/long').split(',').map(Number);
    const time = Date.parse(`${field('Origin date/time')} GMT`);
    return { id: link.split('/').pop().replace('.html', '') || String(time), time, lat, lon, depth: parseFloat(field('Depth')) || 0,
      mag: round1(parseFloat(field('Magnitude'))), magType: 'ml', place: field('Location'), url: link.replace(/^http:/, 'https:'), type: 'earthquake' };
  }).filter(q => Number.isFinite(q.time) && Number.isFinite(q.lat) && Number.isFinite(q.lon) && Number.isFinite(q.mag));
}

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s,(-])(\S)/g, (m, a, b) => a + b.toUpperCase());

const SOURCES = [
  { key: 'iceland', name: 'IMO', prefix: 'imo', page: 'https://en.vedur.is/earthquakes-and-volcanism/earthquakes/',
    load: async (start) => (await fetchJson(`https://${workerHost}/iceland`)).quakes
      .filter(q => q.time >= start)
      .map(q => ({ ...q, id: q.id, magType: 'ml', type: 'earthquake', place: q.place ? `${q.place}, Iceland` : 'Iceland' })) },
  { key: 'france', name: 'RéNaSS', prefix: 'fr', page: 'https://renass.unistra.fr/',
    load: async (start) => parseFdsnText(await text(`https://api.franceseisme.fr/fdsnws/event/1/query?format=text&starttime=${iso(start)}`))
      .map(q => ({ ...q, place: q.place.replace(/^Event of magnitude [\d.]+,\s*/i, '') || 'France' })) },
  { key: 'switzerland', name: 'SED', prefix: 'ch', page: 'https://www.seismo.ethz.ch/en/earthquakes/',
    load: async (start) => parseFdsnText(await text(`https://eida.ethz.ch/fdsnws/event/1/query?format=text&starttime=${iso(start)}`))
      .map(q => ({ ...q, id: q.id.split('/').pop(), place: q.place ? `${q.place}, Switzerland` : 'Switzerland' })) },
  { key: 'netherlands', name: 'KNMI', prefix: 'nl', page: 'https://www.knmi.nl/nederland-nu/seismologie/aardbevingen',
    load: async (start) => parseFdsnText(await text(`https://rdsa.knmi.nl/fdsnws/event/1/query?format=text&starttime=${iso(start)}`)) },
  { key: 'uk', name: 'BGS', prefix: 'uk', page: 'https://www.earthquakes.bgs.ac.uk/',
    load: async (start) => parseBgsRss(await text('https://www.earthquakes.bgs.ac.uk/feeds/MhSeismology.xml'))
      .filter(q => q.time >= start).map(q => ({ ...q, place: q.place ? `${titleCase(q.place)}, UK` : 'UK' })) },
  { key: 'canada', name: 'NRCan', prefix: 'ca', page: 'https://earthquakescanada.nrcan.gc.ca/',
    load: async (start) => parseFdsnText(await text(`https://earthquakescanada.nrcan.gc.ca/fdsnws/event/1/query?format=text&starttime=${iso(start)}`))
      .map(q => ({ ...q, place: q.place.split('/')[0].trim() || 'Canada' })) }
];

const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
async function text(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (r.status === 204) return '';              // FDSN: no quakes in the period
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

const cache = new Map();   // key -> { at, quakes }
// Returns { iceland: [...], france: [...], ... }: each list in the same shape as the other feeds' quakes, last 24 hours.
// A source that fails keeps its last good list for up to an hour.
export async function fetchNationalQuakes() {
  const now = Date.now(), start = now - DAY, out = {};
  await Promise.all(SOURCES.map(async (s) => {
    const c = cache.get(s.key);
    if (!c || now - c.at > SLOW_MS) {
      try {
        const quakes = (await s.load(start)).map(q => ({
          felt: 0, tsunami: 0, alert: 'none', ...q,
          id: `${s.prefix}-${q.id}`, source: s.name, url: q.url || s.page, listPage: !q.url,  // no page per quake: link the agency's list ageSec: Math.max(0, (now - q.time) / 1000)
        }));
        cache.set(s.key, { at: now, quakes });
      } catch (e) {
        console.warn('National quake feed failed:', s.name, e);
        if (c && now - c.at > 3600e3) cache.delete(s.key);
        else if (c) c.at = now - SLOW_MS + 60e3;  // try again in a minute
      }
    }
    out[s.key] = (cache.get(s.key)?.quakes || []).filter(q => now - q.time <= DAY)
      .map(q => ({ ...q, ageSec: Math.max(0, (now - q.time) / 1000) }));
  }));
  return out;
}
