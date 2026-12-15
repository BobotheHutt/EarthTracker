const H = { headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'Mozilla/5.0 (EarthTracker source check)' } };
const since = new Date(Date.now() - 864e5).toISOString().slice(0, 19);
const get = async (u, o = {}) => { try { const r = await fetch(u, { ...H, ...o, signal: AbortSignal.timeout(40000) }); const t = await r.text();
  console.log(`\n===== ${u}\n${r.status} | ${r.headers.get('content-type')} | CORS: ${r.headers.get('access-control-allow-origin')} | len ${t.length}`); return t; }
  catch (e) { console.log(`\n===== ${u}\nERROR ${e.cause?.code || ''} ${e.message}`); return ''; } };
const strip = (t) => t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
// Spain
for (const u of ['https://www.ign.es/web/ign/portal/ultimos-terremotos/-/ultimos-terremotos/get10dias']) {
  const t = await get(u); console.log(t.slice(0, 1500)); const s = strip(t); console.log('STRIP', s.slice(0, 1500));
}
// Mexico: the 'últimos' page
{ const t = await get('http://www.ssn.unam.mx/sismicidad/ultimos/'); const s = strip(t);
  const rows = [...s.matchAll(/(\d\.\d) (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([-\d.]+) ([-\d.]+) ([\d.]+)/g)]; console.log('rows', rows.length, rows.slice(0, 3).map(r => r[0]));
  const i = s.indexOf('Magnitud'); console.log(s.slice(i, i + 1500));
  console.log([...new Set([...t.matchAll(/["']([^"'\s]*(?:ultimos|lista|json|ajax|csv|reporte)[^"'\s]*)["']/gi)].map(m => m[1]))].slice(0, 30).join('\n')); }
// Kamchatka over https, QuakeML
{ const t = await get(`https://sdis.emsd.ru/fdsnws/event/1/query?starttime=${since}`);
  const mags = [...t.matchAll(/<mag>\s*<value>([-\d.]+)/g)].map(m => +m[1]); const ev = (t.match(/<event /g) || []).length;
  console.log(`events ${ev}, mags ${mags.length}, below M1 ${mags.filter(x => x < 1).length}, M1-2.5 ${mags.filter(x => x >= 1 && x < 2.5).length}, min ${Math.min(...mags)}`);
  console.log(t.slice(0, 2500)); }
{ const since7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19); const t = await get(`https://sdis.emsd.ru/fdsnws/event/1/query?starttime=${since7}`);
  const mags = [...t.matchAll(/<mag>\s*<value>([-\d.]+)/g)].map(m => +m[1]); console.log(`7 days: ${mags.length}, below 2.5 ${mags.filter(x => x < 2.5).length}, min ${Math.min(...mags)}`); }
// India: last 24 h
{ const t = await get('https://riseq.seismo.gov.in/riseq/earthquake'); const items = [...t.matchAll(/data-json='([^']+)'/g)].map(m => JSON.parse(m[1]));
  const day = items.filter(x => Date.parse(x.origin_time.replace(' IST', '+05:30').replace(' ', 'T')) > Date.now() - 864e5);
  const m = day.map(x => parseFloat(x.magnitude_depth.replace('M:', '')));
  console.log(`items ${items.length}, last 24h ${day.length}, below 2.5 ${m.filter(v => v < 2.5).length}, min ${Math.min(...m)}`); console.log(JSON.stringify(day.slice(0, 3))); }
