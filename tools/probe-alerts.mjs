// Temporary: a closer look at the usable official volcano and tsunami alert sources.
const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (EarthTracker probe)' } }); return [r, await r.text()]; };
const show = (t, s) => console.log(`\n### ${t}\n${s}`);

// JMA: current warnings, the volcano list (coordinates?), tsunami list fields, and what kinds of messages the long feed carries
{
  const [, w] = await get('https://www.jma.go.jp/bosai/volcano/data/warning.json'); const W = JSON.parse(w);
  show('JMA warning.json', `${W.length} entries\n` + W.map(e => `${e.reportDatetime} ${e.volcanoInfos[0]?.items.map(i => `${i.areas.map(a => a.name + '#' + a.code).join('/')}: ${i.name} (code ${i.code}, ${i.condition})`).join('; ')}`).join('\n'));
  const [, l] = await get('https://www.jma.go.jp/bosai/volcano/const/volcano_list.json'); const L = JSON.parse(l);
  show('JMA volcano_list.json', `${Array.isArray(L) ? L.length : Object.keys(L).length} items; sample: ${JSON.stringify(Array.isArray(L) ? L.slice(0, 3) : Object.entries(L).slice(0, 3))}`);
  const [, t] = await get('https://www.jma.go.jp/bosai/tsunami/data/list.json'); const T = JSON.parse(t);
  show('JMA tsunami list.json', `${T.length} entries\n` + T.slice(0, 6).map(e => `${e.rdt} ${e.ttl} ${e.ift} ${e.anm} M${e.mag} at ${e.at} kinds: ${[...new Set((e.kind || []).map(k => k.kind))].join(', ')} | keys ${Object.keys(e).join(',')}`).join('\n'));
  const [, f] = await get('https://www.data.jma.go.jp/developer/xml/feed/eqvol_l.xml');
  const titles = {}; for (const m of f.matchAll(/<title>([^<]+)<\/title>/g)) titles[m[1]] = (titles[m[1]] || 0) + 1;
  show('JMA eqvol_l titles', JSON.stringify(titles));
  const one = [...f.matchAll(/<entry>[\s\S]*?<\/entry>/g)].map(m => m[0]).find(e => /噴火警報|噴火速報|火山の状況/.test(e));
  if (one) { const url = one.match(/href="([^"]+)"/)[1]; const [, x] = await get(url); show('JMA one volcano message ' + url, x.replace(/\s+/g, ' ').slice(0, 2500)); }
}
// Iceland VONA RSS
{ const [r, x] = await get('https://en.vedur.is/earthquakes-and-volcanism/volcanoes/vona-notifications/rss.xml'); show(`IMO VONA rss: HTTP ${r.status} CORS ${r.headers.get('access-control-allow-origin')}`, x.replace(/\s+/g, ' ').slice(0, 2500)); }
// Indonesia MAGMA levels page: the table rows
{
  const [, h] = await get('https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas');
  const body = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const i = body.search(/Level IV|Awas|Siaga/);
  show('MAGMA levels (text around the levels)', body.slice(Math.max(0, i - 2000), i + 4000).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
}
// Etna/Stromboli bulletins: links to PDFs on the list page
{
  const [, h] = await get('https://www.ct.ingv.it/index.php/monitoraggio-e-sorveglianza/prodotti-del-monitoraggio/comunicati-attivita-vulcanica');
  show('INGV-OE bulletin links', [...h.matchAll(/href="([^"]*Comunicato[^"]*)"/g)].slice(0, 10).map(m => m[1]).join('\n'));
}
// NOAA CAP for a bulletin, and CORS
{ const [r, x] = await get('https://www.tsunami.gov/events/xml/PHEBAtom.xml'); show(`NOAA PTWC: CORS ${r.headers.get('access-control-allow-origin')}`, (x.match(/href="([^"]*CAP[^"]*)"/) || [])[1] || 'no CAP link'); }
