// Temporary: USGS's historic_seismicity vector tile service: what it holds and who publishes it.
const UA = { 'User-Agent': 'EarthTracker probe (github.com/BobotheHutt/EarthTracker)' };
const get = async (u) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(60000), headers: UA }); const t = await r.text(); console.log(`\n### ${u} — HTTP ${r.status}, ${r.headers.get('access-control-allow-origin')}, ${t.length} bytes`); return t; } catch (e) { console.log('FAILED', u, e.message); return ''; } };
const js = await get('https://earthquake.usgs.gov/earthquakes/eventpage/chunk-Q6DOO4G3.js');
const k = js.indexOf('historic_seismicity/VectorTileServer'); console.log('PAINT', js.slice(k, k + 1500).replace(/\s+/g, ' '));
const svc = 'https://tiles.arcgis.com/tiles/v01gqwM5QqNysAAi/arcgis/rest/services/historic_seismicity/VectorTileServer';
console.log((await get(svc + '?f=pjson')).slice(0, 3000));
console.log((await get(svc + '/resources/styles/root.json')).slice(0, 1500));
console.log((await get(svc + '/info/iteminfo?f=pjson')).slice(0, 3000));
console.log((await get('https://www.arcgis.com/sharing/rest/portals/v01gqwM5QqNysAAi?f=pjson')).slice(0, 800));
const items = await get('https://www.arcgis.com/sharing/rest/search?f=json&q=title:historic_seismicity%20orgid:v01gqwM5QqNysAAi');
console.log(items.slice(0, 3000));
