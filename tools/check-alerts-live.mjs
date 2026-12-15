// Reads the real official volcano and tsunami sources and runs our parsers on them (js/feeds/official-alerts.js and the
// Worker's parseNoaaAtom), to catch an agency changing its format. Run on GitHub (.github/workflows/check-alerts-live.yml):
// this container can't reach the agencies. Fails if a source that answered can't be read.
import fs from 'node:fs';
import vm from 'node:vm';
import { JMA_VOLCANO_LIST, JMA_VOLCANO_WARNINGS, JMA_TSUNAMI, MAGMA_LEVELS, BMKG_M5, parseJmaVolcanoes, parseMagma, magmaElevated,
  parseJmaTsunami, parseBmkg, noaaSeverity } from '../js/feeds/official-alerts.js';

let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };
const get = async (url, as = 'json') => {
  const r = await fetch(url, { signal: AbortSignal.timeout(45000), headers: { 'User-Agent': 'EarthTracker (earthtracker.net)', Origin: 'https://earthtracker.net' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { body: as === 'json' ? await r.json() : await r.text(), cors: r.headers.get('access-control-allow-origin') };
};
const tryIt = async (name, f) => { try { await f(); } catch (e) { ok(false, `${name}: ${e.cause?.code || ''} ${e.message}`); } };

await tryIt('JMA volcanoes', async () => {
  const [l, w] = [await get(JMA_VOLCANO_LIST), await get(JMA_VOLCANO_WARNINGS)];
  const v = parseJmaVolcanoes(w.body, l.body);
  ok(l.body.length > 100, `JMA volcano list: ${l.body.length} volcanoes (browser-readable: ${l.cors})`);
  ok(w.cors === '*' && v.length > 0 && v.every(x => Number.isFinite(x.lat) && x.color), `JMA warnings above level 1: ${v.map(x => `${x.name} (${x.levelLocal})`).join(', ')}`);
});
await tryIt('JMA tsunami', async () => {
  const t = await get(JMA_TSUNAMI);
  const all = parseJmaTsunami(t.body, Date.now(), 24 * 365);
  ok(t.cors === '*' && Array.isArray(t.body) && all.every(x => x.severity && Number.isFinite(x.time)), `JMA tsunami messages: ${t.body.length} listed; latest per event: ${all.slice(0, 5).map(x => `${new Date(x.time).toISOString().slice(0, 10)} ${x.place} ${x.severity}`).join('; ')}`);
});
await tryIt('BMKG', async () => {
  const b = await get(BMKG_M5);
  const all = parseBmkg(b.body, Date.now(), 24 * 365);
  ok(b.cors === '*' && all.length >= 5, `BMKG M5+: ${all.length} with a tsunami call (${all.slice(0, 3).map(x => `M${x.mag} ${x.place}: ${x.remark}`).join('; ')})`);
});
await tryIt('MAGMA', async () => {
  const h = await get(MAGMA_LEVELS, 'text');
  const e = parseMagma(h.body);
  const gvp = (await get('https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-volcanoes/volcanoes.json')).body.all;
  const { list, unmatched } = magmaElevated(e, gvp);
  const by = [4, 3, 2, 1].map(l => `${e.filter(x => x.level === l).length} at level ${l}`).join(', ');
  ok(e.length >= 40, `MAGMA: ${e.length} volcanoes (${by})`);
  ok(list.length >= e.filter(x => x.level >= 2).length - 3, `placed on the map: ${list.map(x => `${x.name} ${x.levelLocal}`).join(', ')}${unmatched.length ? `; not found: ${unmatched.join(', ')}` : ''}`);
});
await tryIt('NOAA', async () => {
  const src = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseNoaaAtom, NOAA_FEEDS });';
  const W = vm.runInThisContext(src);
  for (const [center, url] of W.NOAA_FEEDS) {
    const x = await get(url, 'text'), b = W.parseNoaaAtom(x.body, center);
    ok(b.length >= 1 && b.every(y => y.category && Number.isFinite(y.time)), `NOAA ${center}: ${b.map(y => `${new Date(y.time).toISOString().slice(0, 16)} ${y.category} (${noaaSeverity(y.category)}) ${y.region} M${y.mag}`).join('; ')}`);
  }
});
console.log(fails ? `\n${fails} failed` : '\nlive official alerts: all checks passed');
process.exit(fails ? 1 : 0);
