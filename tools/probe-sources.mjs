const H = { headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'Mozilla/5.0 (EarthTracker source check)' } };
const since = new Date(Date.now() - 864e5).toISOString().slice(0, 19);
const get = async (u, o = {}) => { try { const r = await fetch(u, { ...H, ...o, signal: AbortSignal.timeout(40000) }); const t = await r.text();
  console.log(`\n===== ${u}\n${r.status} | ${r.headers.get('content-type')} | CORS: ${r.headers.get('access-control-allow-origin')} | len ${t.length}`); return t; }
  catch (e) { console.log(`\n===== ${u}\nERROR ${e.cause?.code || ''} ${e.message}`); return ''; } };
const strip = (t) => t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const fdsnStats = (t) => { const rows = t.split('\n').filter(l => l && l[0] !== '#'); const m = rows.map(l => parseFloat(l.split('|')[10])).filter(Number.isFinite);
  console.log(`rows ${rows.length}, below M1 ${m.filter(x => x < 1).length}, M1-2.5 ${m.filter(x => x >= 1 && x < 2.5).length}, min ${Math.min(...m)}`); console.log(t.split('\n').slice(0, 4).join('\n')); };

// Colombia SGC FDSN
for (const u of [`http://sismo.sgc.gov.co:8080/fdsnws/event/1/query?starttime=${since}&format=text`, `http://sismo.sgc.gov.co:8080/fdsnws/event/1/query?starttime=${since}`,
  `http://sismo.sgc.gov.co:8080/fdsnws/event/1/query?starttime=${since}&nodata=204&format=text&orderby=time`, 'http://sismo.sgc.gov.co:8080/fdsnws/event/1/', 'http://sismo.sgc.gov.co:8080/fdsnws/event/1/catalogs',
  `https://sismo.sgc.gov.co:8080/fdsnws/event/1/query?starttime=${since}&format=text`, `https://sismo.sgc.gov.co/fdsnws/event/1/query?starttime=${since}&format=text`]) {
  const t = await get(u); if (t.includes('|')) fdsnStats(t); else console.log(strip(t).slice(0, 700));
}
// Kamchatka
for (const u of [`http://sdis.emsd.ru/fdsnws/event/1/query?starttime=${since}&format=text`, `http://sdis.emsd.ru/fdsnws/event/1/query?starttime=${since}`, 'http://sdis.emsd.ru/fdsnws/event/1/', `https://sdis.emsd.ru/fdsnws/event/1/query?starttime=${since}&format=text`]) {
  const t = await get(u); if (t.includes('|')) fdsnStats(t); else console.log(strip(t).slice(0, 700));
}
// Philippines
{ const t = await get('https://earthquake.phivolcs.dost.gov.ph/'); const s = strip(t);
  const rows = [...s.matchAll(/(\d{1,2} \w+ \d{4} - \d\d:\d\d [AP]M) ([\d.]+) ([\d.]+) (\d+) ([\d.]+) /g)];
  const today = rows.filter(r => r[1].startsWith(rows[0]?.[1].split(' - ')[0]));
  const m = rows.slice(0, 300).map(r => +r[5]);
  console.log(`rows ${rows.length}; first day ${today.length} rows; of first 300: below M1 ${m.filter(x => x < 1).length}, M1-2.5 ${m.filter(x => x < 2.5 && x >= 1).length}, min ${Math.min(...m)}`); console.log(rows.slice(0, 5).map(r => r[0]).join('\n'));
  console.log('LAST', rows.at(-1)?.[0]); console.log('links', [...new Set([...t.matchAll(/href="([^"]+)"/g)].map(m => m[1]))].slice(0, 15).join(' ')); }
// Mexico
for (const u of ['http://www.ssn.unam.mx/rss/ultimos-sismos.xml', 'http://www.ssn.unam.mx/epicentros/index/listaEpicentros', 'http://www2.ssn.unam.mx:8080/catalogo/', 'http://www.ssn.unam.mx/sismicidad/ultimos/']) {
  const t = await get(u); console.log('items', (t.match(/<item>/g) || []).length, strip(t).slice(0, 900));
}
// Chile
{ const d = new Date(); const ymd = (x) => x.toISOString().slice(0, 10).replace(/-/g, '');
  for (const x of [new Date(d - 864e5)]) { const u = `https://www.sismologia.cl/sismicidad/catalogo/${ymd(x).slice(0, 4)}/${ymd(x).slice(4, 6)}/${ymd(x)}.html`;
    const t = await get(u); const s = strip(t); const m = [...s.matchAll(/ ([\d.]+) (Ml?v|Mw|Mww|Ml|Mb)\b/gi)].map(r => +r[1]);
    console.log(`quakes ${m.length}, min ${Math.min(...m)}, below 2.5 ${m.filter(v => v < 2.5).length}`); console.log(s.slice(s.indexOf('Notas'), s.indexOf('Notas') + 500)); } }
// Spain IGN: find the data URL behind the page
{ const t = await get('https://www.ign.es/web/ign/portal/ultimos-terremotos');
  const hits = [...new Set([...t.matchAll(/["']([^"'\s]*(?:terremot|sismo|resource|p_p_resource|ajax|csv|getTerr)[^"'\s]*)["']/gi)].map(m => m[1]))].filter(x => x.length < 300);
  console.log(hits.slice(0, 40).join('\n')); }
// India
{ const t = await get('https://riseq.seismo.gov.in/riseq/earthquake'); const i = t.indexOf('data-json'); console.log(t.slice(i - 100, i + 1500).replace(/\s+/g, ' '));
  const hits = [...new Set([...t.matchAll(/["']([^"'\s]*(?:riseq|api|json|ajax)[^"'\s]*)["']/gi)].map(m => m[1]))].filter(x => x.length < 200); console.log(hits.slice(0, 30).join('\n')); }
// Argentina
{ const t = await get('http://contenidos.inpres.gob.ar/'); console.log([...new Set([...t.matchAll(/href="([^"]*sism[^"]*)"/gi)].map(m => m[1]))].join('\n')); }
