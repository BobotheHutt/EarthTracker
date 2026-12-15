// Live check of the national quake feeds against the real agencies (run on GitHub, which can reach them; publishes nothing).
// Iceland is read straight from the Met Office page with the Worker's own parser, since the Worker relay may not be deployed yet.
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseIceland, ICELAND_PAGE });';
const { parseIceland, ICELAND_PAGE } = vm.runInThisContext(src);
const page = await (await fetch(ICELAND_PAGE)).text();
const ice = parseIceland(page).filter(q => Date.now() - q.time < 86400e3);
console.log(`## Iceland (page parsed): ${ice.length} in 24 h, below M1 ${ice.filter(q => q.mag < 1).length}; e.g. ${JSON.stringify(ice[0])}`);
// the browser module asks the Worker for Iceland; answer that one request here with the parsed page
const realFetch = globalThis.fetch;
globalThis.fetch = (url, o) => String(url).includes('/iceland') ? Promise.resolve(new Response(JSON.stringify({ quakes: parseIceland(page) }), { status: 200 })) : realFetch(url, o);
const { fetchNationalQuakes } = await import('../js/feeds/national-quakes.js');
const all = await fetchNationalQuakes();
for (const [k, list] of Object.entries(all)) {
  console.log(`## ${k}: ${list.length} quakes in 24 h, below M1 ${list.filter(q => q.mag < 1).length}, types ${[...new Set(list.map(q => q.type))].join('/')}; e.g. ${JSON.stringify(list[0] || null)?.slice(0, 330)}`);
}
