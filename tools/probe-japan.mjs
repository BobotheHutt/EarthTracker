// Temporary: does the NOA list page exist, and do JMA's quakes merge cleanly with USGS and EMSC's copies of them?
import { mergeCatalogues } from '../js/feeds/seismic-feeds.js';
import { fetchNationalQuakes } from '../js/feeds/national-quakes.js';
for (const u of ['https://bbnet.gein.noa.gr/HL/seismicity/latest-events', 'https://bbnet.gein.noa.gr/HL/', 'https://www.gein.noa.gr/en/']) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); console.log('PAGE', u, r.status, (await r.text()).match(/<title>([^<]*)/)?.[1]); } catch (e) { console.log('PAGE', u, e.message); }
}
const nat = await fetchNationalQuakes();
const usgs = (await (await fetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson')).json()).features
  .map(f => ({ id: f.id, time: f.properties.time, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], mag: f.properties.mag, source: 'USGS' }));
const since = new Date(Date.now() - 864e5).toISOString().slice(0, 19);
const emsc = (await (await fetch(`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=3000&start=${since}`)).json()).features
  .map(f => ({ id: f.id, time: Date.parse(f.properties.time), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], mag: f.properties.mag, source: 'EMSC' }));
const inBox = (q, la0, la1, lo0, lo1) => q.lat >= la0 && q.lat <= la1 && q.lon >= lo0 && q.lon <= lo1;
for (const [k, box] of [['japan', [20, 50, 120, 155]], ['greece', [33, 43, 18, 31]]]) {
  const mine = nat[k] || [];
  const u = usgs.filter(q => inBox(q, ...box)), e = emsc.filter(q => inBox(q, ...box));
  const merged = mergeCatalogues([u, mine, e]);
  const by = (s) => merged.filter(q => q.source === s).length;
  console.log(`## ${k}: own ${mine.length} (below M1 ${mine.filter(q => q.mag < 1).length}, reviewed ${mine.filter(q => q.reviewed).length}); in the area USGS ${u.length}, EMSC ${e.length}; after merge USGS ${by('USGS')}, ${k} ${by(mine[0]?.source)}, EMSC ${by('EMSC')} (EMSC dropped as copies: ${e.length - by('EMSC')}, ${k} dropped as copies of USGS: ${mine.length - by(mine[0]?.source)})`);
  console.log('   newest', JSON.stringify(mine.sort((a, b) => b.time - a.time)[0]), 'age min', ((Date.now() - mine[0]?.time) / 6e4).toFixed(0));
}
