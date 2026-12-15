// Temporary probe: JMA live lists, and every agency in the FDSN registry that serves events.
const H = { headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'EarthTracker source check' } };
const show = async (u, n = 1500) => {
  try {
    const r = await fetch(u, H); const t = await r.text();
    console.log('\n=====', u, r.status, r.headers.get('content-type'), 'CORS:', r.headers.get('access-control-allow-origin'), 'len', t.length);
    return t;
  } catch (e) { console.log('\n=====', u, 'ERROR', e.message); return ''; }
};
// --- JMA
for (const u of ['https://www.data.jma.go.jp/eew/data/hypo/', 'https://www.data.jma.go.jp/eew/data/hypo/index.html']) {
  const t = await show(u);
  const body = t.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  console.log(body.slice(0, 1500));
  console.log('links:', [...new Set([...t.matchAll(/(?:href|src)=["']([^"']+)["']/g)].map(m => m[1]))].slice(0, 60).join(' '));
}
const map = await show('https://www.jma.go.jp/bosai/map.html');
const scripts = [...map.matchAll(/src=["']([^"']+\.js[^"']*)["']/g)].map(m => new URL(m[1], 'https://www.jma.go.jp/bosai/').href);
console.log('scripts', scripts.join(' '));
for (const s of scripts) {
  const t = await show(s);
  const hits = [...t.matchAll(/["'`][^"'`]{0,80}hypo[^"'`]{0,80}["'`]/g)].map(m => m[0]);
  console.log('hypo strings:', [...new Set(hits)].slice(0, 40).join('\n'));
}
// --- FDSN registry
const reg = await (await fetch('https://www.fdsn.org/ws/datacenters/1/query?includedatasets=false&format=json')).json().catch(e => (console.log('registry', e.message), null));
const ev = [];
for (const dc of reg?.datacenters || []) for (const rep of dc.repositories || []) for (const s of rep.services || [])
  if (/fdsnws-event/i.test(s.name)) ev.push({ dc: dc.name, full: dc.fullName, url: s.url });
console.log('\nEVENT SERVICES', ev.length);
const since = new Date(Date.now() - 864e5).toISOString().slice(0, 19);
for (const e of ev) {
  const base = e.url.replace(/\/?$/, '/').replace(/application\.wadl\/?$/, '');
  const u = `${base}query?starttime=${since}&format=text&limit=5000`;
  try {
    const ac = AbortSignal.timeout(25000);
    const r = await fetch(u, { ...H, signal: ac }); const t = await r.text();
    const rows = t.split('\n').filter(l => l && !l.startsWith('#'));
    const mags = rows.map(l => parseFloat(l.split('|')[10])).filter(Number.isFinite);
    const lat = rows.map(l => parseFloat(l.split('|')[2])), lon = rows.map(l => parseFloat(l.split('|')[3]));
    console.log(`EV ${e.dc} | ${e.full} | ${r.status} | CORS ${r.headers.get('access-control-allow-origin')} | n=${rows.length} | <1: ${mags.filter(m => m < 1).length} | 1-2: ${mags.filter(m => m >= 1 && m < 2).length} | minM ${Math.min(...mags)} | lat ${Math.min(...lat).toFixed(0)}..${Math.max(...lat).toFixed(0)} lon ${Math.min(...lon).toFixed(0)}..${Math.max(...lon).toFixed(0)} | ${u}`);
  } catch (err) { console.log(`EV ${e.dc} | ${e.full} | ERROR ${err.message} | ${u}`); }
}
