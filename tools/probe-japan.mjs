// Temporary probe: what official Japanese hypocenter lists are reachable, and in what form.
const urls = [
  'https://api.earthtracker.net/',
  'https://api.earthtracker.net/iceland',
  'https://www.data.jma.go.jp/eqev/data/daily_map/index.html',
  'https://www.data.jma.go.jp/eqev/data/daily_map/20261213.html',
  'https://www.data.jma.go.jp/eqev/data/daily_map/20261212.html',
  'https://www.hinet.bosai.go.jp/hypo/',
  'https://www.hinet.bosai.go.jp/hypomap/',
  'https://www.hinet.bosai.go.jp/?LANG=ja&m=hypomap',
  'https://www.hinet.bosai.go.jp/hypomap/mapper/hypolist.php',
];
for (const u of urls) {
  try {
    const r = await fetch(u, { headers: { Origin: 'https://earthtracker.net' } });
    const t = await r.text();
    console.log('\n=====', u, r.status, r.headers.get('content-type'), 'CORS:', r.headers.get('access-control-allow-origin'), 'len', t.length);
    const body = t.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    console.log(body.slice(0, 2500));
    const pre = t.match(/<pre[\s\S]*?<\/pre>/i);
    if (pre) { const lines = pre[0].split('\n'); console.log('--- PRE lines:', lines.length); console.log(lines.slice(0, 25).join('\n')); console.log(lines.slice(-5).join('\n')); }
    const links = [...t.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => /hypo|list|txt|csv|json|daily/i.test(h));
    console.log('--- links:', [...new Set(links)].slice(0, 40).join(' '));
  } catch (e) { console.log('\n=====', u, 'ERROR', e.message); }
}
