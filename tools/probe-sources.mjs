// One-off: which national earthquake catalogues publish small quakes in the last 24 hours, and can a browser on
// earthtracker.net read them (Access-Control-Allow-Origin)? Runs on GitHub (probe-sources.yml). Publishes nothing.
const H = 3600e3, now = Date.now(), d1 = new Date(now - 24 * H).toISOString().slice(0, 19);
const UA = { 'user-agent': 'EarthTracker source check (+https://earthtracker.net)', Origin: 'https://earthtracker.net' };
const fdsn = (base, extra = '') => `${base}/fdsnws/event/1/query?format=text&starttime=${d1}${extra}`;
const SOURCES = [
  ['IMO api/earthquakes', 'https://www.vedur.is/api/earthquakes', 'imojson'],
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
    } else if (kind === 'imojson') {
      const j = JSON.parse(body), keys = Object.keys(j), list = j.pinCushion || [];
      const statuses = {}; for (const e of list) statuses[e.status] = (statuses[e.status] || 0) + 1;
      const recent = list.filter(e => now - Date.parse(e.time + 'Z') < 24 * H);
      detail = `top keys ${keys.join(',')}; pinCushion ${list.length} (${recent.length} in 24 h: ${buckets(recent.map(e => e.magnitude))}); statuses ${JSON.stringify(statuses)}; cache-control ${r.headers.get('cache-control')}; first ${JSON.stringify(list[0])}; other keys: ${keys.filter(k => k !== 'pinCushion').map(k => k + '=' + JSON.stringify(j[k]).slice(0, 400)).join(' | ')}`;
    } else if (kind === 'nextscan') {
      const chunks = [...new Set([...body.matchAll(/(?:src|href)="(https:\/\/static\.vedur\.is[^"]+\.js)"/g)].map(m => m[1]))];
      const found = new Set();
      const scan = (txt) => { for (const m of txt.matchAll(/https?:\/\/[a-z0-9.-]*vedur\.is\/[A-Za-z0-9_\/.{}$-]*/g)) found.add(m[0]); for (const m of txt.matchAll(/["'`](\/[A-Za-z0-9_\/-]*(?:skjalft|quake|earthquake|api)[A-Za-z0-9_\/.?=&-]*)["'`]/gi)) found.add(m[1]); for (const m of txt.matchAll(/https?:\/\/[a-z0-9.-]+\/(?:[A-Za-z0-9_\/-]*)(?:skjalft|quake)[A-Za-z0-9_\/.-]*/gi)) found.add(m[0]); };
      scan(body);
      for (const c of chunks) { try { scan(await (await fetch(c, { signal: AbortSignal.timeout(20000) })).text()); } catch { } }
      detail = `${chunks.length} code files; addresses: ${[...found].filter(u => !/static\.vedur|\.png|\.svg|\.css|favicon/.test(u)).join(' ')}`;
    } else if (kind === 'imocount') {
      const objs = body.match(/\{'t':new Date\([^}]*\}/g) || [];
      const mags = objs.map(o => parseFloat((o.match(/'s':'([^']*)'/) || [])[1]));
      const qs = objs.map(o => parseFloat((o.match(/'q':'([^']*)'/) || [])[1]));
      detail = `${objs.length} quakes in the page (48 h): ${buckets(mags.filter(Number.isFinite))}; quality values ${[...new Set(qs)].slice(0, 10).join(',')}; last: ${objs.at(-1)}`;
    } else if (kind === 'bgs') {
      const items = body.split('<item>').slice(1);
      detail = `${items.length} items; first: ${(items[0] || '').slice(0, 700).replace(/\s+/g, ' ')}`;
    } else if (kind === 'imohtml') {
      const i = body.indexOf('quakeInfo');
      const scripts = [...body.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]).join(' ');
      detail = i >= 0 ? `quakeInfo at ${i}: ${body.slice(i, i + 900)}` : `no quakeInfo; scripts: ${scripts.slice(0, 600)}; json urls: ${[...body.matchAll(/["'](\/[^"']*(json|quake|skjalft)[^"']*)["']/gi)].map(m => m[1]).slice(0, 15).join(' ')}`;
    } else if (r.ok && kind === 'rawtext') detail = body.slice(0, 700).replace(/\n/g, ' \\n ');
    else detail = body.slice(0, kind === 'raw' ? 900 : 250).replace(/\s+/g, ' ');
    console.log(`## ${name}: HTTP ${r.status}, CORS ${cors}, ${body.length} bytes. ${detail}`);
  } catch (e) { console.log(`## ${name}: failed (${e.message})`); }
}
