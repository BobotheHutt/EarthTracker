// Live check of the national quake feeds against the real agencies (run on GitHub, which can reach them; publishes nothing).
// The Worker's relays (Iceland, Mexico) are answered here from the agencies' own pages with the Worker's own
// parsers, since Cloudflare asks GitHub's machines to prove they're human.
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseIceland, ICELAND_PAGE, parseMexico, SSN_PAGE, parseIndia, NCS_PAGE, parseTaiwan, CWA_FEEDS, cwaTime });';
const W = vm.runInThisContext(src), { parseIceland, ICELAND_PAGE } = W;
const page = await (await fetch(ICELAND_PAGE)).text();
const ice = parseIceland(page).filter(q => Date.now() - q.time < 86400e3);
console.log(`## Iceland (page parsed): ${ice.length} in 24 h, below M1 ${ice.filter(q => q.mag < 1).length}; e.g. ${JSON.stringify(ice[0])}`);
// the browser module asks the Worker for Iceland; answer that one request here with the parsed page
const realFetch = globalThis.fetch;
const relayed = {
  '/iceland': () => parseIceland(page),
  '/mexico': async () => W.parseMexico(await (await realFetch(W.SSN_PAGE)).text()),
  '/taiwan': async () => {
    if (!process.env.CWA_KEY) { console.log('## Taiwan: skipped (no CWA_KEY repository secret)'); return []; }
    const lists = await Promise.all(W.CWA_FEEDS.map(async id => {
      const r = await realFetch(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/${id}?Authorization=${encodeURIComponent(process.env.CWA_KEY)}&format=JSON&timeFrom=${W.cwaTime(Date.now() - 2 * 86400e3)}`);
      const j = r.ok ? await r.json() : null;
      const raw = j?.records?.Earthquake || j?.records?.earthquake || [];
      console.log(`## Taiwan ${id}: HTTP ${r.status}, ${raw.length} reports; first report's fields: ${JSON.stringify(raw[0] || null).slice(0, 900)}`);
      return j ? W.parseTaiwan(j) : [];
    }));
    return lists.flat();
  },
  '/india': async () => {
    const html = await (await realFetch(W.NCS_PAGE)).text(), all = W.parseIndia(html), first = html.search(/<td>\s*\d{4}-\d\d-\d\d \d\d?:\d\d:\d\d IST/);
    console.log(`## India (page parsed): ${html.length} bytes, first table row at byte ${first}, ${all.length} quakes, newest ${new Date(all[0]?.time).toISOString()}, oldest ${new Date(all.at(-1)?.time).toISOString()}`);
    return W.parseIndia(html, Date.now() - 2 * 86400e3);
  },
};
globalThis.fetch = async (url, o) => {
  const route = Object.keys(relayed).find(r => String(url).endsWith(r));
  return route ? new Response(JSON.stringify({ quakes: await relayed[route]() }), { status: 200 }) : realFetch(url, o);
};
const { fetchNationalQuakes } = await import('../js/feeds/national-quakes.js');
const all = await fetchNationalQuakes();
for (const [k, list] of Object.entries(all)) {
  console.log(`## ${k}: ${list.length} quakes in 24 h, below M1 ${list.filter(q => q.mag < 1).length}, types ${[...new Set(list.map(q => q.type))].join('/')}; e.g. ${JSON.stringify(list[0] || null)?.slice(0, 330)}`);
}
