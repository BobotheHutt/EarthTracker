// Temporary, round 2: find the data behind the official pages.
const UA = { 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)', Origin: 'https://earthtracker.net' };
async function get(name, url, opts = {}) {
  const t = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...opts, headers: { ...UA, ...(opts.headers || {}) } });
    const body = await r.text();
    console.log(`\n### ${name} — HTTP ${r.status}, ${r.headers.get('content-type')}, CORS ${r.headers.get('access-control-allow-origin')}, ${body.length} bytes, ${Date.now() - t} ms, ${r.url}`);
    return body;
  } catch (e) { console.log(`\n### ${name} — FAILED ${e.cause?.code || ''} ${e.message}`); return ''; }
}
const grepLines = (s, re, n = 25) => s.split(/\n/).filter(l => re.test(l)).slice(0, n).forEach(l => console.log('  | ' + l.trim().slice(0, 300)));

// Taiwan
let js = await get('CWA EQ-Index.js', 'https://www.cwa.gov.tw/V8/assets/js/EQ-Index.js');
grepLines(js, /url|ajax|json|\.js|Data\//i);
for (const u of ['https://www.cwa.gov.tw/Data/js/EQ/EQ_List.js', 'https://www.cwa.gov.tw/Data/js/eq/EQ_List.js']) {
  const b = await get('CWA guess ' + u, u); console.log(b.slice(0, 1500));
}
const sc = await get('scweb page', 'https://scweb.cwa.gov.tw/zh-tw/earthquake/data/');
grepLines(sc, /ajaxhandler|csv|\$\.(ajax|post|get)|url\s*:|data\s*:/i, 40);
for (const [n, u, o] of [
  ['scweb ajaxhandler GET', 'https://scweb.cwa.gov.tw/zh-tw/earthquake/ajaxhandler', {}],
  ['scweb ajaxhandler POST', 'https://scweb.cwa.gov.tw/zh-tw/earthquake/ajaxhandler', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' }, body: 'draw=1&start=0&length=50&Search=&txtSDate=2026-12-14&txtEDate=2026-12-15&ddlCity=&ddlCitySta=&txtIntensityB=&txtIntensityE=&txtLonB=&txtLonE=&txtLatB=&txtLatE=&txtMB=&txtME=&txtDepthB=&txtDepthE=&ddlTag=' }],
]) { const b = await get(n, u, o); console.log(b.slice(0, 2500)); }

// Korea
js = await get('KMA recent-eqk js', 'https://www.weather.go.kr/w/resources/js/app-2021/app-eqk-vol-recent-eqk.js');
grepLines(js, /url|\.do|ajax|json|fetch|\.xml/i, 40);
js = await get('KMA eqk-report js', 'https://www.weather.go.kr/w/resources/js/app-2021/eqk-report.js');
grepLines(js, /url|\.do|ajax|json|fetch|\.xml/i, 40);

// India
const nc = await get('NCS recent', 'https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake');
const i = nc.search(/latitude|"lat"|lat\s*:/i); console.log('  first lat at ' + i + ': ' + nc.slice(Math.max(0, i - 600), i + 900).replace(/\s+/g, ' '));
grepLines(nc, /\.json|geojson|ajax|url\s*:|var\s+\w+\s*=\s*[\[{]/i, 30);
const ev = nc.match(/riseq\/earthquake\/event\/[^"']+/); if (ev) { const b = await get('NCS event', 'https://riseq.seismo.gov.in/' + ev[0]); const j = b.search(/Magnitude/i); console.log(b.slice(j - 300, j + 1500).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')); }
