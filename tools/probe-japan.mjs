const H = { headers: { Origin: 'https://earthtracker.net' } };
for (const d of ['20261215', '20261214', '20261213']) {
  const u = `https://www.jma.go.jp/bosai/hypo/data/${d.slice(0,4)}/${d.slice(4,6)}/hypo${d}.geojson`;
  try {
    const r = await fetch(u, H); const t = await r.text();
    console.log('\n=====', u, r.status, r.headers.get('content-type'), 'CORS:', r.headers.get('access-control-allow-origin'), 'len', t.length, 'last-modified', r.headers.get('last-modified'), 'cache', r.headers.get('cache-control'));
    if (r.status !== 200) continue;
    const j = JSON.parse(t); const f = j.features || [];
    console.log('top keys', Object.keys(j), 'features', f.length);
    console.log(JSON.stringify(f.slice(0, 3), null, 1).slice(0, 2500));
    console.log('LAST', JSON.stringify(f.slice(-2)).slice(0, 1200));
    const keys = {}; for (const x of f) for (const k of Object.keys(x.properties || {})) keys[k] = (keys[k] || 0) + 1; console.log('prop keys', keys);
  } catch (e) { console.log('ERR', u, e.message); }
}
