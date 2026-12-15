// How many quakes each catalogue lists in the last 24 hours, by size. A one-off check of what the site gets and what it
// leaves out. Runs on GitHub (.github/workflows/count-sources.yml), which can reach the agencies.
const H = 3600e3, now = Date.now(), start = new Date(now - 24 * H).toISOString().slice(0, 19);
const UA = { 'user-agent': 'EarthTracker source check (+https://earthtracker.net)' };
const buckets = (mags) => {
  const b = { 'below M1': 0, 'M1-2': 0, 'M2-2.5': 0, 'M2.5+': 0 };
  for (const m of mags) b[m < 1 ? 'below M1' : m < 2 ? 'M1-2' : m < 2.5 ? 'M2-2.5' : 'M2.5+']++;
  return Object.entries(b).map(([k, v]) => `${k} ${v}`).join(', ');
};
const top = (items, key, n = 12) => {
  const c = new Map(); for (const x of items) c.set(key(x), (c.get(key(x)) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(', ');
};
async function get(name, url, parse) {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    await parse(r);
  } catch (e) { console.log(`\n## ${name}: unavailable (${e.message})`); }
}

await get('USGS all_day.geojson (what the site loads)', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson', async (r) => {
  const f = (await r.json()).features.filter(x => Number.isFinite(x.properties.mag));
  console.log(`\n## USGS all_day.geojson (what the site loads): ${f.length} events: ${buckets(f.map(x => x.properties.mag))}`);
  console.log(`   types: ${top(f, x => x.properties.type)}`);
  console.log(`   below M1 by network: ${top(f.filter(x => x.properties.mag < 1), x => x.properties.net)}`);
  console.log(`   all by network: ${top(f, x => x.properties.net, 20)}`);
});
await get('EMSC', `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=20000&start=${start}`, async (r) => {
  const f = (await r.json()).features.filter(x => Number.isFinite(parseFloat(x.properties.mag)));
  const mags = f.map(x => parseFloat(x.properties.mag));
  console.log(`\n## EMSC, every size (the site asks for M2.0+ only): ${f.length} events: ${buckets(mags)}`);
  console.log(`   below M2 by region: ${top(f.filter(x => parseFloat(x.properties.mag) < 2), x => x.properties.flynn_region, 20)}`);
  console.log(`   below M2 by agency: ${top(f.filter(x => parseFloat(x.properties.mag) < 2), x => x.properties.auth, 20)}`);
  const usBox = f.filter(x => { const [lon, lat] = x.geometry.coordinates; return lat > 18 && lat < 72 && (lon < -60 || lon > 170); });
  console.log(`   of which in the US/Alaska/Hawaii area (USGS covers these): ${usBox.length}`);
});
await get('GeoNet (New Zealand)', 'https://api.geonet.org.nz/quake?MMI=-1', async (r) => {
  const f = (await r.json()).features.filter(x => now - Date.parse(x.properties.time) < 24 * H);
  console.log(`\n## GeoNet, last 24 h (the site loads all): ${f.length} events: ${buckets(f.map(x => Number(x.properties.magnitude)))}`);
});
await get('INGV (Italy)', `https://webservices.ingv.it/fdsnws/event/1/query?format=text&starttime=${start}&limit=20000`, async (r) => {
  const rows = (await r.text()).split('\n').filter(l => l && l[0] !== '#').map(l => l.split('|'));
  console.log(`\n## INGV (Italy), every size (the site doesn't use it directly): ${rows.length} events: ${buckets(rows.map(c => parseFloat(c[10])).filter(Number.isFinite))}`);
});

// Can a browser on earthtracker.net read these directly? (the Access-Control-Allow-Origin header)
for (const [name, url] of [
  ['INGV text', `https://webservices.ingv.it/fdsnws/event/1/query?format=text&starttime=${start}&limit=5`],
  ['INGV geojson', `https://webservices.ingv.it/fdsnws/event/1/query?format=geojson&starttime=${start}&limit=5`],
  ['EMSC json', `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=5&start=${start}`]
]) {
  try {
    const r = await fetch(url, { headers: { ...UA, Origin: 'https://earthtracker.net' }, signal: AbortSignal.timeout(30000) });
    const body = await r.text();
    console.log(`\n## CORS ${name}: HTTP ${r.status}, allow-origin=${r.headers.get('access-control-allow-origin')}, type=${r.headers.get('content-type')}, ${body.length} bytes: ${body.slice(0, 300).replace(/\n/g, ' \\n ')}`);
  } catch (e) { console.log(`\n## CORS ${name}: ${e.message}`); }
}
