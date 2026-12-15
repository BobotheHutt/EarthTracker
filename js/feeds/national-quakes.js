// Small quakes from national networks that the big catalogues (USGS, EMSC) don't pass on. All official agency data:
//   Iceland      Icelandic Met Office: its own earthquake page, relayed by our Cloudflare Worker (/iceland), because the
//                page doesn't let other websites read it and the Met Office's data feed has no coordinates
//   France       RéNaSS / BCSF (mainland France, Mayotte, the French Antilles)
//   Switzerland  Swiss Seismological Service (ETH Zurich)
//   Netherlands  KNMI (including the induced quakes in Groningen)
//   UK           British Geological Survey
//   Canada       Natural Resources Canada
//   Japan        Japan Meteorological Agency: the hypocenter files behind its own epicenter map (about 700 quakes a day, most
//                below M1). The day's quakes are automatic locations to the minute; JMA's staff review them the next day.
//   Greece       National Observatory of Athens, Institute of Geodynamics (reviewed by its analysts)
//   Mexico       Servicio Sismológico Nacional: its "últimos sismos" page, relayed by the Worker (/mexico); quakes below M4
//                come in SSN's daily report, so they can be up to a day late
//   India        National Center for Seismology: its "recent earthquakes" page, relayed by the Worker (/india); India and its
//                neighbours (Nepal, Pakistan, Afghanistan, Tibet, Myanmar), mostly M2.5 and up
//   Taiwan       Central Weather Administration: its felt-quake reports (English), relayed by the Worker (/taiwan), which holds
//                the free API key CWA asks for; the quakes felt in Taiwan, mostly M3 and up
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

// JMA's daily hypocenter GeoJSON: date "2026/12/15.13:28" (automatic, to the minute) or "2026/12/14.00:07:46.94"
// (reviewed), Japan time; depth and magnitude as strings; an empty magnitude means none yet.
export function parseJmaHypo(json) {
  return (json?.features || []).map(f => {
    const p = f.properties || {}, [lon, lat] = f.geometry?.coordinates || [];
    const m = String(p.date || '').match(/^(\d{4})\/(\d\d)\/(\d\d)\.(\d\d):(\d\d)(?::(\d\d(?:\.\d+)?))?/);
    if (!m || String(p.mag ?? '').trim() === '') return null;
    // A time to the minute is placed mid-minute, so it is at most 30 s off and still matches the same quake from USGS or EMSC
    const time = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`) + (m[6] === undefined ? 30e3 : parseFloat(m[6]) * 1e3);
    const place = titleCase(String(p.place || '').trim()).replace(/\bPref\b/g, 'Prefecture');
    return { id: `${m.slice(1, 6).join('')}${m[6] ? m[6].replace('.', '') : ''}-${lat}-${lon}`, time, lat: +lat, lon: +lon,
      depth: Math.abs(parseFloat(p.dep)) || 0, mag: round1(parseFloat(p.mag)), magType: 'Mj', reviewed: m[6] !== undefined,
      place: place ? `${place}, Japan` : 'Japan', type: 'earthquake' };
  }).filter(q => q && Number.isFinite(q.time) && Number.isFinite(q.lat) && Number.isFinite(q.lon) && Number.isFinite(q.mag));
}
const jstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const jmaFile = (d) => `https://www.jma.go.jp/bosai/hypo/data/${d.slice(0, 4)}/${d.slice(4, 6)}/hypo${d}.geojson`;

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s,(-])(\S)/g, (m, a, b) => a + b.toUpperCase());

// "42 km al SUROESTE de LAS CHOAPAS, VER" -> "42 km SW of Las Choapas, VER"
const RUMBO = { NORTE: 'N', SUR: 'S', ESTE: 'E', OESTE: 'W', NORESTE: 'NE', NOROESTE: 'NW', SURESTE: 'SE', SUROESTE: 'SW' };
export function mexicoPlace(s) {
  const m = String(s || '').match(/^(\d+ km) al (\w+) de (.+?)(?:, ([A-Z]{2,5}))?$/);
  if (!m) return String(s || '').trim();
  return `${m[1]} ${RUMBO[m[2]] || titleCase(m[2])} of ${titleCase(m[3])}${m[4] ? `, ${m[4]}` : ''}`;
}

// NCS gives each quake's place relative to an Indian town, and separately the country or region it is in:
// ("41km ENE of Ukhrul, Manipur, India", "Myanmar") -> "41 km ENE of Ukhrul, Manipur, India (Myanmar)"
export function indiaPlace(place, region) {
  const p = String(place || '').replace(/(\d)km\b/, '$1 km').trim(), r = String(region || '').trim();
  if (!p) return r || 'India';
  return r && !p.toLowerCase().includes(r.toLowerCase()) ? `${p} (${r})` : p;
}

const SOURCES = [
  { key: 'iceland', name: 'IMO', prefix: 'imo', page: 'https://en.vedur.is/earthquakes-and-volcanism/earthquakes/',
    load: async (start) => (await fetchJson(`https://${workerHost}/iceland`)).quakes
      .filter(q => q.time >= start)
      .map(q => ({ ...q, id: q.id, magType: 'ml', type: 'earthquake', place: q.place ? `${q.place.replace(/\s+/g, ' ').trim()}, Iceland` : 'Iceland' })) },   // the page has double spaces in place names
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
      .map(q => ({ ...q, place: q.place.split('/')[0].trim() || 'Canada' })) },
  { key: 'mexico', name: 'SSN', prefix: 'mx', page: 'http://www.ssn.unam.mx/sismicidad/ultimos/',
    load: async (start) => (await fetchJson(`https://${workerHost}/mexico`)).quakes.filter(q => q.time >= start)
      .map(q => ({ ...q, magType: 'ml', type: 'earthquake', place: q.place ? `${mexicoPlace(q.place)}, Mexico` : 'Mexico' })) },
  { key: 'india', name: 'NCS', prefix: 'in', page: 'https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake',
    load: async (start) => (await fetchJson(`https://${workerHost}/india`)).quakes.filter(q => q.time >= start)
      .map(({ region, ...q }) => ({ ...q, magType: 'ml', type: 'earthquake', url: q.url || undefined, place: indiaPlace(q.place, region) })) },
  { key: 'taiwan', name: 'CWA', prefix: 'tw', page: 'https://scweb.cwa.gov.tw/en-us/earthquake/data/',
    load: async (start) => (await fetchJson(`https://${workerHost}/taiwan`)).quakes.filter(q => q.time >= start)
      .map(({ significant, ...q }) => ({ ...q, magType: 'ml', type: 'earthquake', url: q.url || undefined,
        place: q.place ? (/taiwan/i.test(q.place) ? q.place : `${q.place}, Taiwan`) : 'Taiwan' })) },
  { key: 'japan', name: 'JMA', prefix: 'jma', page: 'https://www.jma.go.jp/bosai/map.html#contents=hypo',
    load: async (start) => {
      const days = [...new Set([jstDay(start), jstDay(Date.now())])];   // the Japan-time days the last 24 hours cover
      const files = await Promise.all(days.map(d => fetch(jmaFile(d), { signal: AbortSignal.timeout(20000) })
        .then(r => (r.status === 404 ? null : r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status} for ${jmaFile(d)}`))))));
      return files.flatMap(parseJmaHypo).filter(q => q.time >= start);
    } },
  { key: 'greece', name: 'NOA', prefix: 'noa', page: 'https://bbnet.gein.noa.gr/HL/',
    load: async (start) => parseFdsnText(await text(`https://eida.gein.noa.gr/fdsnws/event/1/query?format=text&starttime=${iso(start)}`, 40000))
      .map(q => ({ ...q, place: q.place || 'Greece' })) }
];

const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
async function text(url, ms = 15000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (r.status === 204) return '';              // FDSN: no quakes in the period
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

const cache = new Map();   // key -> { at, quakes }
// Returns { iceland: [...], france: [...], ... }: each list in the same shape as the other feeds' quakes, last 24 hours.
// A source that fails keeps its last good list for up to an hour. onEach(key, list), if given, is called as each source
// finishes, so the page can show it without waiting for the slowest.
export async function fetchNationalQuakes(onEach) {
  const now = Date.now(), start = now - DAY, out = {};
  await Promise.all(SOURCES.map(async (s) => {
    const c = cache.get(s.key);
    if (!c || now - c.at > SLOW_MS) {
      try {
        const quakes = (await s.load(start)).map(q => ({
          felt: 0, tsunami: 0, alert: 'none', ...q,
          id: `${s.prefix}-${q.id}`, source: s.name, url: q.url || s.page, listPage: !q.url,  // no page per quake: link the agency's list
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
    if (onEach) onEach(s.key, out[s.key]);
  }));
  return out;
}
