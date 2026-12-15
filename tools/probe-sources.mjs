// Temporary probe of official quake lists in Latin America and Asia: status, whether a website may read them (CORS), and a sample.
const H = { headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'Mozilla/5.0 (EarthTracker source check)' } };
const now = new Date(), d = (ms) => new Date(now - ms);
const ymd = (x, sep = '') => x.toISOString().slice(0, 10).replace(/-/g, sep);
const since = d(864e5).toISOString().slice(0, 19), y = now.getUTCFullYear(), mm = String(now.getUTCMonth() + 1).padStart(2, '0'), dd = String(now.getUTCDate()).padStart(2, '0');
const urls = [
  // Latin America
  'http://www.ssn.unam.mx/rss/ultimos-sismos.xml',
  'http://www.ssn.unam.mx/',
  `https://www.sismologia.cl/sismicidad/catalogo/${y}/${mm}/${ymd(now)}.html`,
  'https://www.sismologia.cl/',
  'https://www.igepn.edu.ec/portal/sismos/index2.html',
  `https://data.igepn.edu.ec/eqevents/browser/${y}/${mm}/${dd}.html`,
  `https://data.igepn.edu.ec/fdsnws/event/1/query?starttime=${since}&format=text`,
  'https://ultimosismo.igp.gob.pe/',
  `https://ultimosismo.igp.gob.pe/api/ultimo-sismo/ajaxb/${y}`,
  'https://www.sgc.gov.co/sismos',
  `http://sismo.sgc.gov.co:8080/fdsnws/event/1/query?starttime=${since}&format=text`,
  'https://www.ovsicori.una.ac.cr/',
  'https://rsn.ucr.ac.cr/actividad-sismica/ultimos-sismos',
  'http://contenidos.inpres.gob.ar/buscar_sismo',
  'https://www.snet.gob.sv/ver/sismologia/registro/ultimos+sismos/',
  'https://www.ign.es/web/ign/portal/ultimos-terremotos',
  // Asia
  'https://earthquake.phivolcs.dost.gov.ph/',
  'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json',
  'https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json',
  `https://deprem.afad.gov.tr/apiv2/event/filter?start=${since}&end=${now.toISOString().slice(0, 19)}`,
  'http://www.koeri.boun.edu.tr/scripts/lst0.asp',
  'https://www.ceic.ac.cn/ajax/google?rand=1',
  'https://news.ceic.ac.cn/',
  'https://riseq.seismo.gov.in/riseq/earthquake',
  'https://seismo.gov.in/',
  'https://www.weather.go.kr/w/eqk-vol/search/korea.do',
  'https://irsc.ut.ac.ir/',
  'http://irsc.ut.ac.ir/events_list.xml',
  'https://www.seismonepal.gov.np/earthquakes',
  'https://www.gsi.gov.il/eng/',
  'https://earthquake.tmd.go.th/inside.html',
  'http://www.ceme.gsras.ru/new/ssd_news.htm',
  'https://www.emsd.ru/ts/all.php',
  'http://seismo.kz/en/',
];
for (const u of urls) {
  try {
    const r = await fetch(u, { ...H, signal: AbortSignal.timeout(30000), redirect: 'follow' });
    const t = await r.text();
    const body = t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
    console.log(`\n===== ${u}\n${r.status} ${r.url !== u ? '-> ' + r.url + ' ' : ''}| ${r.headers.get('content-type')} | CORS: ${r.headers.get('access-control-allow-origin')} | len ${t.length}`);
    console.log('TEXT:', body.slice(0, 900));
    const data = [...new Set([...t.matchAll(/["'(]([^"'()\s<>]*(?:json|xml|csv|txt|api|ajax|fdsn|query|lista?|catalog)[^"'()\s<>]*)["')]/gi)].map(m => m[1]))].filter(x => x.length < 160).slice(0, 25);
    if (data.length) console.log('DATA-LIKE:', data.join('  '));
  } catch (e) { console.log(`\n===== ${u}\nERROR ${e.cause?.code || ''} ${e.message}`); }
}
