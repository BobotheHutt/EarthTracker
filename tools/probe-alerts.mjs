// Temporary: checks candidate official volcano and tsunami alert sources (reachable, valid certificate, browser-readable).
const URLS = [
  ['JMA eqvol (minute feed)', 'https://www.data.jma.go.jp/developer/xml/feed/eqvol.xml'],
  ['JMA eqvol long', 'https://www.data.jma.go.jp/developer/xml/feed/eqvol_l.xml'],
  ['JMA bosai volcano list', 'https://www.jma.go.jp/bosai/volcano/const/volcano_list.json'],
  ['JMA bosai volcano warning', 'https://www.jma.go.jp/bosai/volcano/data/warning.json'],
  ['JMA bosai tsunami list', 'https://www.jma.go.jp/bosai/tsunami/data/list.json'],
  ['BMKG autogempa', 'https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json'],
  ['BMKG gempaterkini', 'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json'],
  ['BMKG data page', 'https://www.bmkg.go.id/data/gempabumi'],
  ['MAGMA tingkat aktivitas', 'https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas'],
  ['NOAA PTWC atom', 'https://www.tsunami.gov/events/xml/PHEBAtom.xml'],
  ['NOAA NTWC atom', 'https://www.tsunami.gov/events/xml/PAAQAtom.xml'],
  ['IMO VONA', 'https://en.vedur.is/earthquakes-and-volcanism/volcanoes/vona-notifications/'],
  ['INGV-OE comunicati', 'https://www.ct.ingv.it/index.php/monitoraggio-e-sorveglianza/prodotti-del-monitoraggio/comunicati-attivita-vulcanica'],
  ['Sernageomin RNVV', 'https://rnvv.sernageomin.cl/'],
  ['SHOA', 'https://www.shoa.cl/'],
  ['IG-EPN', 'https://www.igepn.edu.ec/'],
  ['SGC volcanes', 'https://www2.sgc.gov.co/volcanes/index.html'],
  ['IGP Peru volcanes', 'https://ovs.igp.gob.pe/'],
];
for (const [name, url] of URLS) {
  const t = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)' } });
    const body = await r.text();
    console.log(`\n### ${name} — HTTP ${r.status}, ${r.headers.get('content-type')}, CORS ${r.headers.get('access-control-allow-origin')}, ${body.length} bytes, ${Date.now() - t} ms, ${r.url}`);
    console.log(body.replace(/\s+/g, ' ').slice(0, 1500));
    for (const m of body.matchAll(/href="([^"]*(json|xml|api|rss|atom|feed)[^"]*)"/gi)) console.log('  link:', m[1]);
  } catch (e) { console.log(`\n### ${name} — FAILED ${e.cause?.code || ''} ${e.message} (${Date.now() - t} ms)`); }
}
