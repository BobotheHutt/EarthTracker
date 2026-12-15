// Temporary: CWA earthquake datasets (schema from CWA's public API docs, dataset pages on data.gov.tw).
async function get(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)', Origin: 'https://earthtracker.net' } });
    const t = await r.text(); console.log(`\n### ${url} — HTTP ${r.status}, ${r.headers.get('content-type')}, CORS ${r.headers.get('access-control-allow-origin')}, ${t.length} bytes`); return t; }
  catch (e) { console.log(`\n### ${url} — FAILED ${e.cause?.code || ''} ${e.message}`); return ''; }
}
for (const id of ['97095', '17202', '6068']) { const t = await get(`https://data.gov.tw/api/v2/rest/dataset/${id}`); console.log(t.slice(0, 3000)); }
const sw = await get('https://opendata.cwa.gov.tw/dist/opendata-swagger.html');
const refs = [...sw.matchAll(/["']([^"']*(?:json|yaml|swagger|apidoc)[^"']*)["']/gi)].map(m => m[1]); console.log('refs', [...new Set(refs)].join('  '));
for (const u of ['https://opendata.cwa.gov.tw/apidoc/v1', 'https://opendata.cwa.gov.tw/dist/apidoc/v1.json', 'https://opendata.cwa.gov.tw/apidoc/v1/swagger.json']) {
  const t = await get(u); if (!t) continue;
  console.log(t.slice(0, 300));
  for (const m of t.matchAll(/"\/v1\/rest\/datastore\/(E-[^"]+)"[\s\S]{0,400}?"summary"\s*:\s*"([^"]*)"/g)) console.log('  ', m[1], m[2]);
  const i = t.indexOf('E-A0073'); if (i > 0) console.log('E-A0073 ctx', t.slice(i - 100, i + 4000));
  const k = t.indexOf('E-A0016-001'); if (k > 0) console.log('E-A0016 ctx', t.slice(k, k + 3000));
}
