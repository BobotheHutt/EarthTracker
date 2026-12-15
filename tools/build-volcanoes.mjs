// Builds volcanoes.json for the map's Volcanoes layer, from the Smithsonian Global Volcanism Program (GVP) web service.
// NOAA/USGS alert levels are fetched live by the page itself (USGS allows that); GVP does not, so this runs on GitHub
// (.github/workflows/volcanoes.yml) and publishes the result to the "data-volcanoes" branch.
//   ongoing: volcanoes GVP lists as currently erupting (an eruption marked "continuing")
//   all:     every Holocene volcano (id, name, lat, lon, country, region, type, last eruption year) for the optional background layer
//   indonesia: Indonesia's own activity levels (Level II-IV) from PVMBG's MAGMA site, placed on the Smithsonian volcanoes
//            (js/feeds/official-alerts.js). Optional: if MAGMA is down or its page changes, the rest is published without it.
import { writeFileSync } from 'node:fs';
import { MAGMA_LEVELS, parseMagma, magmaElevated } from '../js/feeds/official-alerts.js';

const WFS = 'https://webservices.volcano.si.edu/geoserver/GVP-VOTW/wfs';
const OUT = process.argv[2] || 'volcanoes.json';

async function wfs(typeName, extra = {}) {
  const url = new URL(WFS);
  const q = { service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName, outputFormat: 'application/json', ...extra };
  for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return (await res.json()).features || [];
    } catch (e) { if (attempt === 2) throw e; await new Promise(r => setTimeout(r, 3000)); }
  }
}

const all = (await wfs('GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes', {
  propertyName: 'Volcano_Number,Volcano_Name,Country,Region,Primary_Volcano_Type,Last_Eruption_Year,GeoLocation'
})).map(f => ({
  id: f.properties.Volcano_Number, name: f.properties.Volcano_Name, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
  country: f.properties.Country, region: f.properties.Region, type: f.properties.Primary_Volcano_Type, last: f.properties.Last_Eruption_Year
}));
const byId = new Map(all.map(v => [v.id, v]));

const rows = await wfs('GVP-VOTW:E3WebApp_Eruptions1960', { cql_filter: "ContinuingEruption='True'" });
const latest = new Map();
for (const f of rows) {
  const p = f.properties, cur = latest.get(p.VolcanoNumber);
  if (!cur || String(p.StartDate) > String(cur.StartDate)) latest.set(p.VolcanoNumber, { ...p, coords: f.geometry.coordinates });
}
const ongoing = [...latest.values()].map(p => {
  const v = byId.get(p.VolcanoNumber);
  const s = String(p.StartDate || '');
  return {
    id: p.VolcanoNumber, name: p.VolcanoName, lat: p.coords[1], lon: p.coords[0],
    country: v?.country || '', region: v?.region || '', type: v?.type || '',
    start: s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : (p.StartDateYear ? String(p.StartDateYear) : ''),
    vei: p.ExplosivityIndexMax ?? null
  };
}).sort((a, b) => b.start.localeCompare(a.start));

if (all.length < 1000 || ongoing.length < 3) { console.error(`Suspicious result (all ${all.length}, ongoing ${ongoing.length}), not publishing`); process.exit(1); }
let indonesia = null;
try {
  const res = await fetch(MAGMA_LEVELS, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'EarthTracker (earthtracker.net)' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const entries = parseMagma(await res.text());
  // MAGMA watches about 70 volcanoes; far fewer means the page has changed and the parse can't be trusted
  if (entries.length < 40) throw new Error(`only ${entries.length} volcanoes on the levels page`);
  const { list, unmatched } = magmaElevated(entries, all);
  indonesia = { fetched: Date.now(), watched: entries.length, list };
  console.log(`Indonesia (MAGMA): ${entries.length} volcanoes watched, ${list.length} at Level II or above` +
    (unmatched.length ? `; not found in the Smithsonian list: ${unmatched.join(', ')}` : ''));
} catch (e) { console.log(`Indonesia (MAGMA) left out this time: ${e.message || e}`); }

writeFileSync(OUT, JSON.stringify({ generated: Date.now(), ongoing, all, ...(indonesia ? { indonesia } : {}) }));
console.log(`volcanoes.json: ${ongoing.length} ongoing, ${all.length} Holocene volcanoes`);
