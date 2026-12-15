// Temporary: where USGS's event-page "historic seismicity" layer comes from.
const UA = { 'User-Agent': 'EarthTracker probe (github.com/BobotheHutt/EarthTracker)' };
const base = 'https://earthquake.usgs.gov/earthquakes/eventpage/';
const get = async (u) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(60000), headers: UA }); return r.ok ? await r.text() : ''; } catch { return ''; } };
const main = await get(base + 'main-5SBGUKDI.js');
let i = -1; while ((i = main.indexOf('historic-seismicity', i + 1)) >= 0) console.log('MAIN ctx:', main.slice(Math.max(0, i - 400), i + 400).replace(/\s+/g, ' '));
const chunks = [...new Set([...main.matchAll(/["'(]\.?\/?(chunk-[A-Z0-9]+\.js)["')]/g)].map(m => m[1]))];
console.log('chunks', chunks.length, chunks.join(' '));
for (const c of chunks) {
  const js = await get(base + c);
  for (const re of [/historic[^"'`]{0,60}/gi, /https?:\/\/[^"'`\s]*(?:tiles|arcgis|basemap|seismicity|MapServer)[^"'`\s]*/g, /minmagnitude[^"'`]{0,40}/g]) {
    const hits = [...new Set([...js.matchAll(re)].map(m => m[0]))].slice(0, 20);
    if (hits.length) console.log(c, '|', re.source.slice(0, 14), '=>', hits.join(' || '));
  }
  let k = js.search(/historic-seismicity|Historic Seismicity/i);
  if (k >= 0) console.log('CTX', c, js.slice(Math.max(0, k - 1500), k + 1500).replace(/\s+/g, ' '));
}
for (const u of ['https://earthquake.usgs.gov/arcgis/rest/services/eq/EQ_Catalog/MapServer?f=pjson', 'https://earthquake.usgs.gov/arcgis/rest/services/eq/EQ_Catalog/MapServer/0?f=pjson']) {
  const t = await get(u); console.log('\n###', u, t.length); console.log(t.slice(0, 2500));
}
