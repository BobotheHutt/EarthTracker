// One-off: which national earthquake catalogues publish small quakes in the last 24 hours, and can a browser on
// earthtracker.net read them (Access-Control-Allow-Origin)? Runs on GitHub (probe-sources.yml). Publishes nothing.
const H = 3600e3, now = Date.now(), d1 = new Date(now - 24 * H).toISOString().slice(0, 19);
const UA = { 'user-agent': 'EarthTracker source check (+https://earthtracker.net)', Origin: 'https://earthtracker.net' };
const fdsn = (base, extra = '') => `${base}/fdsnws/event/1/query?format=text&starttime=${d1}${extra}`;
const SOURCES = [
  ['IMO api root', 'https://api.vedur.is/skjalftalisa/v1/', 'raw'],
  ['IMO api docs', 'https://api.vedur.is/skjalftalisa/v1/docs', 'raw'],
  ['IMO api openapi', 'https://api.vedur.is/skjalftalisa/v1/openapi.json', 'raw'],
  ['IMO quake/array POST', 'https://api.vedur.is/skjalftalisa/v1/quake/array', 'imo'],
  ['IMO hraun SIL list (48 h)', 'https://hraun.vedur.is/ja/skjalftar/skjlisti.html', 'raw'],
  ['IMO vedur.is quakes json', 'https://www.vedur.is/skjalftar-og-eldgos/jardskjalftar/json', 'raw'],
  ['IMO en.vedur.is earthquakes', 'https://en.vedur.is/earthquakes-and-volcanism/earthquakes/', 'raw'],
  ['Canada NRCan', fdsn('https://earthquakescanada.nrcan.gc.ca'), 'rawtext'],
  ['France RENASS', fdsn('https://api.franceseisme.fr'), 'rawtext'],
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
    } else if (r.ok && kind === 'rawtext') detail = body.slice(0, 700).replace(/\n/g, ' \\n ');
    else detail = body.slice(0, kind === 'raw' ? 900 : 250).replace(/\s+/g, ' ');
    console.log(`## ${name}: HTTP ${r.status}, CORS ${cors}, ${body.length} bytes. ${detail}`);
  } catch (e) { console.log(`## ${name}: failed (${e.message})`); }
}
