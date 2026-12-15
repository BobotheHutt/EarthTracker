// One-off: which national earthquake catalogues publish small quakes in the last 24 hours, and can a browser on
// earthtracker.net read them (Access-Control-Allow-Origin)? Runs on GitHub (probe-sources.yml). Publishes nothing.
const H = 3600e3, now = Date.now(), d1 = new Date(now - 24 * H).toISOString().slice(0, 19);
const UA = { 'user-agent': 'EarthTracker source check (+https://earthtracker.net)', Origin: 'https://earthtracker.net' };
const fdsn = (base, extra = '') => `${base}/fdsnws/event/1/query?format=text&starttime=${d1}${extra}`;
const SOURCES = [
  ['Iceland IMO skjalftalisa (POST)', 'https://api.vedur.is/skjalftalisa/v1/quakefilter', 'imo'],
  ['Iceland apis.is (community)', 'https://apis.is/earthquake/is', 'json'],
  ['Japan JMA felt-quake list', 'https://www.jma.go.jp/bosai/quake/data/list.json', 'jma'],
  ['Canada NRCan', fdsn('https://earthquakescanada.nrcan.gc.ca'), 'text'],
  ['Switzerland SED', fdsn('http://arclink.ethz.ch'), 'text'],
  ['Switzerland SED https', fdsn('https://eida.ethz.ch'), 'text'],
  ['France RENASS', fdsn('https://api.franceseisme.fr'), 'text'],
  ['Netherlands KNMI', fdsn('https://rdsa.knmi.nl'), 'text'],
  ['Romania INFP', fdsn('http://eida-sc3.infp.ro'), 'text'],
  ['Norway NNSN', fdsn('https://nnsn.geo.uib.no'), 'text'],
  ['Greece NOA', fdsn('https://eida.gein.noa.gr'), 'text'],
  ['Austria GeoSphere', fdsn('https://eida.geosphere.at'), 'text'],
  ['Spain IGN', fdsn('https://www.ign.es'), 'text'],
  ['GFZ GEOFON (global)', fdsn('https://geofon.gfz.de'), 'text'],
  ['ISC (global, delayed)', fdsn('https://www.isc.ac.uk'), 'text'],
  ['Turkey AFAD', `https://deprem.afad.gov.tr/apiv2/event/filter?start=${d1}&end=${new Date(now).toISOString().slice(0, 19)}&format=json`, 'afad'],
  ['Turkey KOERI', 'http://www.koeri.boun.edu.tr/scripts/lst0.asp', 'raw'],
  ['Chile CSN (community mirror)', 'https://api.xor.cl/sismo/recent', 'json'],
  ['Mexico SSN', 'http://www.ssn.unam.mx/rss/ultimos-sismos.xml', 'raw'],
  ['UK BGS feed', 'https://www.earthquakes.bgs.ac.uk/feeds/MhSeismology.xml', 'raw'],
  ['Indonesia BMKG M5+', 'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json', 'json'],
  ['Indonesia BMKG felt', 'https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json', 'json'],
  ['Taiwan CWA (needs key?)', 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/E-A0016-001', 'raw'],
  ['Philippines PHIVOLCS', 'https://earthquake.phivolcs.dost.gov.ph/', 'raw'],
  ['New Caledonia/IRIS?', fdsn('https://service.iris.edu'), 'text'],
];
const buckets = (m) => { const b = [0, 0, 0, 0]; for (const x of m) b[x < 1 ? 0 : x < 2 ? 1 : x < 2.5 ? 2 : 3]++; return `below M1 ${b[0]}, M1-2 ${b[1]}, M2-2.5 ${b[2]}, M2.5+ ${b[3]}`; };
for (const [name, url, kind] of SOURCES) {
  try {
    const init = { headers: UA, signal: AbortSignal.timeout(40000) };
    if (kind === 'imo') {
      init.method = 'POST';
      init.headers = { ...UA, 'content-type': 'application/json' };
      init.body = JSON.stringify({ start_time: d1.replace('T', ' '), end_time: new Date(now).toISOString().slice(0, 19).replace('T', ' '), depth_min: 0, depth_max: 25, size_min: -5, size_max: 7, event_type: ['qu'], originating_system: ['SIL picks'], area: [[68, -32], [61, -32], [61, -4], [68, -4]], fields: ['event_id', 'lat', 'long', 'time', 'magnitude', 'event_type', 'originating_system'] });
    }
    const r = await fetch(url, init);
    const body = await r.text();
    const cors = r.headers.get('access-control-allow-origin');
    let detail = '';
    if (r.ok && kind === 'text') {
      const rows = body.split('\n').filter(l => l && l[0] !== '#').map(l => l.split('|'));
      detail = `${rows.length} events: ${buckets(rows.map(c => parseFloat(c[10])).filter(Number.isFinite))}`;
    } else if (r.ok && kind === 'jma') {
      const j = JSON.parse(body), recent = j.filter(e => now - Date.parse(e.at) < 24 * H);
      detail = `${j.length} listed, ${recent.length} in 24 h: ${buckets(recent.map(e => parseFloat(e.mag)).filter(Number.isFinite))}; sample ${JSON.stringify(j[0]).slice(0, 250)}`;
    } else if (r.ok && kind === 'imo') {
      const j = JSON.parse(body), mags = j.data?.magnitude || [];
      detail = `${mags.length} events: ${buckets(mags)}; keys ${Object.keys(j.data || j).join(',')}`;
    } else if (r.ok && kind === 'afad') {
      const j = JSON.parse(body);
      detail = `${j.length} events: ${buckets(j.map(e => parseFloat(e.magnitude)))}`;
    } else detail = body.slice(0, 250).replace(/\s+/g, ' ');
    console.log(`## ${name}: HTTP ${r.status}, CORS ${cors}, ${body.length} bytes. ${detail}`);
  } catch (e) { console.log(`## ${name}: failed (${e.message})`); }
}
