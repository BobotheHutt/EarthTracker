// Temporary: candidate official earthquake sources for China, Taiwan, Korea and India.
const URLS = [
  ['CENC speedsearch num=1', 'https://www.ceic.ac.cn/ajax/speedsearch?num=1&page=1'],
  ['CENC speedsearch num=2', 'https://www.ceic.ac.cn/ajax/speedsearch?num=2&page=1'],
  ['CENC speedsearch num=6', 'https://www.ceic.ac.cn/ajax/speedsearch?num=6&page=1'],
  ['CENC news list', 'https://news.ceic.ac.cn/'],
  ['CWA EQ index', 'https://www.cwa.gov.tw/V8/C/E/index.html'],
  ['CWA scweb list', 'https://scweb.cwa.gov.tw/zh-tw/earthquake/data/'],
  ['CWA opendata (no key)', 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/E-A0016-001?format=JSON'],
  ['KMA recent', 'https://www.weather.go.kr/w/eqk-vol/recent-eqk.do'],
  ['KMA korea search', 'https://www.weather.go.kr/w/eqk-vol/search/korea.do'],
  ['KMA data eqkList', 'https://data.kma.go.kr/data/weatherReport/eqkList.do'],
  ['KMA apihub (no key)', 'https://apihub.kma.go.kr/api/typ01/url/eqk_list.php?disp=1'],
  ['NCS recent', 'https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake'],
  ['NCS seismo.gov.in', 'https://seismo.gov.in/'],
];
for (const [name, url] of URLS) {
  const t = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)', Origin: 'https://earthtracker.net' } });
    const body = await r.text();
    console.log(`\n### ${name} — HTTP ${r.status}, ${r.headers.get('content-type')}, CORS ${r.headers.get('access-control-allow-origin')}, ${body.length} bytes, ${Date.now() - t} ms, ${r.url}`);
    const clean = body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/\s+/g, ' ');
    console.log(clean.slice(0, 1200));
    const hits = new Set([...body.matchAll(/["'(]((?:https?:)?\/?[\w./?=&%-]*(?:json|ajax|api|Data\/|\.js\?|eqk|EQ_|earthquake)[\w./?=&%-]*)["')]/gi)].map(m => m[1]));
    if (hits.size) console.log('  refs: ' + [...hits].slice(0, 40).join('  '));
    const i = body.search(/<table/i); if (i > 0) console.log('  TABLE: ' + body.slice(i, i + 2500).replace(/\s+/g, ' '));
  } catch (e) { console.log(`\n### ${name} — FAILED ${e.cause?.code || ''} ${e.message} (${Date.now() - t} ms)`); }
}
