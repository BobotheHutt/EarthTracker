// Temporary probe: find the data behind JMA's epicenter map; check a few more national agencies.
const H = { headers: { Origin: 'https://earthtracker.net', 'User-Agent': 'EarthTracker source check' } };
const get = async (u, ms = 60000) => {
  try { const r = await fetch(u, { ...H, signal: AbortSignal.timeout(ms) }); const t = await r.text();
    console.log('\n=====', u, r.status, r.headers.get('content-type'), 'CORS:', r.headers.get('access-control-allow-origin'), 'len', t.length); return t;
  } catch (e) { console.log('\n=====', u, 'ERROR', e.message); return ''; }
};
const map = await get('https://www.jma.go.jp/bosai/map.html');
const strs = [...new Set([...map.matchAll(/["'`]([^"'`\s]{0,120}(?:hypo|eqev|quake)[^"'`\s]{0,120})["'`]/gi)].map(m => m[1]))];
console.log('strings with hypo/eqev/quake:\n' + strs.slice(0, 120).join('\n'));
for (const m of map.matchAll(/hypo/gi)) { if (m.index % 1 === 0) {} }
const idx = [...map.matchAll(/\/hypo\//g)].slice(0, 8).map(m => map.slice(Math.max(0, m.index - 200), m.index + 200).replace(/\s+/g, ' '));
console.log('contexts:\n' + idx.join('\n---\n'));
for (const u of ['https://www.jma.go.jp/bosai/hypo/data/hypo_list.json', 'https://www.jma.go.jp/bosai/hypo/data/list.json', 'https://www.jma.go.jp/bosai/hypo/data/hypo.json']) { const t = await get(u); console.log(t.slice(0, 600)); }
const since = new Date(Date.now() - 864e5).toISOString().slice(0, 19);
for (const u of [
  `https://eida.gein.noa.gr/fdsnws/event/1/query?starttime=${since}&format=text`,
  `https://www.ign.es/web/resources/sismologia/tproximos/prox.xml`,
  `https://www.ign.es/web/ign/portal/ultimos-terremotos/-/ultimos-terremotos/getAjaxTerremotos?dias=1`,
]) { const t = await get(u, 90000); const rows = t.split('\n'); console.log(rows.length, 'lines'); console.log(rows.slice(0, 12).join('\n').slice(0, 1500)); }
