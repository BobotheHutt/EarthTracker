// Temporary: what USGS's "Historic Seismicity" layer is, and how big the catalogue is at each size.
const UA = { 'User-Agent': 'EarthTracker probe (github.com/BobotheHutt/EarthTracker)' };
async function get(url, n = 1500) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(60000), headers: UA }); const t = await r.text();
    console.log(`\n### ${url} — HTTP ${r.status}, ${r.headers.get('content-type')}, ${t.length} bytes`); if (n) console.log(t.slice(0, n)); return t; }
  catch (e) { console.log(`\n### ${url} — FAILED ${e.message}`); return ''; }
}
// 1. counts
for (const [m, s] of [[4, 1900], [4.5, 1900], [5, 1900], [5.5, 1900], [4, 1973], [4, 2000]]) {
  await get(`https://earthquake.usgs.gov/fdsnws/event/1/count?format=geojson&minmagnitude=${m}&starttime=${s}-01-01&endtime=2026-12-16`, 300);
}
// 2. ArcGIS layers
const lay = await get('https://earthquake.usgs.gov/arcgis/rest/services/eq/EQ_Catalog/MapServer/layers?f=pjson', 0);
try { for (const l of JSON.parse(lay).layers) console.log('LAYER', l.id, l.name, '|', (l.description || '').slice(0, 300).replace(/\s+/g, ' '), '| def:', l.definitionExpression || '', '| minScale', l.minScale, 'maxScale', l.maxScale); } catch (e) { console.log('layers parse', e.message); }
// 3. the event page app: find its map layers
const ev = await get('https://earthquake.usgs.gov/earthquakes/eventpage/us7000abcd/map', 0);
const scripts = [...ev.matchAll(/src="([^"]+\.js[^"]*)"/g)].map(m => new URL(m[1], 'https://earthquake.usgs.gov/earthquakes/eventpage/').href);
console.log('scripts', scripts.join('  '));
for (const s of scripts) {
  const js = await get(s, 0);
  for (const re of [/[Hh]istoric[^"'`]{0,40}/g, /https?:\/\/[^"'`\s]*(?:tiles|arcgis|basemap|seismicity)[^"'`\s]*/g]) {
    const hits = [...new Set([...js.matchAll(re)].map(m => m[0]))].slice(0, 25);
    if (hits.length) console.log('  ', s.split('/').pop(), re.source.slice(0, 20), '=>', hits.join(' || '));
  }
}
