// Temporary, round 3: KMA JSON list and the NCS embedded GeoJSON.
const UA = { 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)', Origin: 'https://earthtracker.net' };
async function get(name, url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: UA });
    const body = await r.text();
    console.log(`\n### ${name} — HTTP ${r.status}, ${r.headers.get('content-type')}, CORS ${r.headers.get('access-control-allow-origin')}, ${body.length} bytes, ${r.url}`);
    return body;
  } catch (e) { console.log(`\n### ${name} — FAILED ${e.cause?.code || ''} ${e.message}`); return ''; }
}
const js = await get('KMA eqk-report js', 'https://www.weather.go.kr/w/resources/js/app-2021/eqk-report.js');
console.log(js);
for (const u of ['https://www.weather.go.kr/w/wnuri-eqk-vol/rest/eqk/list.do', 'https://www.weather.go.kr/wnuri-eqk-vol/rest/eqk/list.do', 'https://www.weather.go.kr/w/wnuri-eqk-vol/eqk/eqk-micro.do', 'https://www.weather.go.kr/w/wnuri-eqk-vol/eqk/report.do']) {
  const b = await get(u, u); console.log(b.slice(0, 1500).replace(/\s+/g, ' '));
}
const nc = await get('NCS recent', 'https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake');
const feats = [...nc.matchAll(/"date":"([^"]+)","time":"([^"]+)","depth":([\d.]+),"magnitude":([\d.]+)[^}]*\},"geometry":\{"type":"Point","coordinates":\[([-\d.]+),([-\d.]+)\]/g)];
console.log('features', feats.length);
const dates = feats.map(f => f[1]).sort();
console.log('oldest', dates[0], 'newest', dates.at(-1));
const by = {}; for (const d of dates) by[d] = (by[d] || 0) + 1; console.log(JSON.stringify(Object.entries(by).slice(-10)));
console.log('mags', JSON.stringify(feats.slice(0, 5).map(f => f.slice(1))));
const i = nc.indexOf(feats[0]?.[0] || 'zzz'); console.log('context before:', nc.slice(Math.max(0, i - 400), i).replace(/\s+/g, ' '));
const rows = [...nc.matchAll(/<tr[\s\S]*?<\/tr>/g)].slice(1, 4).map(m => m[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
console.log('table rows', JSON.stringify(rows));
