const H = { headers: { Origin: 'https://earthtracker.net' } };
const get = async u => { try { const r = await fetch(u, H); const t = await r.text(); console.log('\n=====', u, r.status, r.headers.get('content-type'), 'CORS:', r.headers.get('access-control-allow-origin'), 'len', t.length); return t; } catch (e) { console.log('ERR', u, e.message); return ''; } };
const map = await get('https://www.jma.go.jp/bosai/map.html');
for (const key of ['hypo/data/', 'hypo/data/time.json', 'J.Hypo.draw']) {
  let i = -1; while ((i = map.indexOf(key, i + 1)) >= 0) console.log(`--- ${key} @${i}:\n` + map.slice(Math.max(0, i - 700), i + 900));
}
const time = await get('https://www.jma.go.jp/bosai/hypo/data/time.json'); console.log(time.slice(0, 1500));
