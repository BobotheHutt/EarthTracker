const H = { headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'Mozilla/5.0 (EarthTracker source check)' } };
const get = async (u) => { try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(40000) }); const t = await r.text();
  console.log(`\n===== ${u}\n${r.status} | ${r.headers.get('content-type')} | CORS: ${r.headers.get('access-control-allow-origin')} | len ${t.length}`); return t; }
  catch (e) { console.log(`\n===== ${u}\nERROR ${e.cause?.code || ''} ${e.message}`); return ''; } };
const strip = (t) => t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
{ const t = await get('http://www.ssn.unam.mx/sismicidad/ultimos/'); const s = strip(t);
  console.log('table rows', (s.match(/ °, /g) || []).length);
  for (const k of ['csvLinkPrefix', 'csv_link']) { let i = -1, n = 0; while ((i = t.indexOf(k, i + 1)) >= 0 && n++ < 4) console.log(`--- ${k}:`, t.slice(Math.max(0, i - 300), i + 400).replace(/\s+/g, ' ')); }
  const mags = [...s.matchAll(/ (\d\.\d) \d{4}-\d\d-\d\d \d\d:\d\d:\d\d /g)].map(m => +m[1]); console.log(`mags ${mags.length}, below 2.5 ${mags.filter(v => v < 2.5).length}, below 1 ${mags.filter(v => v < 1).length}`);
  const dates = [...s.matchAll(/ \d\.\d (\d{4}-\d\d-\d\d) /g)].map(m => m[1]); console.log('dates', [...new Set(dates)].join(' '));
}
for (const u of ['http://www.ssn.unam.mx/recursos/csv/ultimos/', 'http://www.ssn.unam.mx/sismicidad/ultimos-utc/']) { const t = await get(u); console.log(strip(t).slice(0, 600)); }
{ const t = await get('https://www.ign.es/web/ign/portal/ultimos-terremotos/-/ultimos-terremotos/get10dias'); const s = strip(t);
  const i = s.search(/\d\d\/\d\d\/\d{4}/); console.log('first date at', i, s.slice(i - 600, i + 1500));
  const rows = [...s.matchAll(/(\d\d\/\d\d\/\d{4}) (\d\d:\d\d:\d\d) ([-\d.]+) ([-\d.]+) (\d+) ([\d.]*) ?(mb|mbLg|Mw|mbVC|mb\s?Lg|ML)?/g)]; console.log('rows', rows.length);
  for (const k of ['getCSV', 'descarga', 'csv', 'kml', 'geojson', 'json']) { const j = t.indexOf(k); if (j >= 0) console.log(`--- ${k}:`, t.slice(Math.max(0, j - 200), j + 300).replace(/\s+/g, ' ')); } }
