// Checks the Worker's fast lane against the full analysis, using NOAA files saved in a folder (default /tmp/cmp/raw).
// Usage: node tools/test-worker.mjs [folder]
import fs from 'node:fs';
import vm from 'node:vm';
// The Worker is one pasted file with no extra exports, so load its source and pull the helpers out of it here.
const workerSrc = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8')
  .replace('export default {', 'const __default = {') + '\n;({ default: __default, parseTail, analyseFast, buoysInPlay, fastLane });';
const loaded = vm.runInThisContext(workerSrc);
const worker = { _fast: loaded };
import { parseDart, analyseBuoy } from '../js/analysis/tide.js';
const dir = process.argv[2] || '/tmp/cmp/raw';
const { parseTail, analyseFast } = worker._fast;
const lineT = (l) => { const p = l.trim().split(/\s+/); return Date.UTC(+p[0], +p[1] - 1, +p[2], +p[3], +p[4], +p[5]) / 1000; };
const cut = (text, endT) => text.split('\n').filter(l => l && (l[0] === '#' || lineT(l) <= endT)).join('\n');

const start = Date.UTC(2026, 10, 30, 0, 0, 0) / 1000;
let n = 0, agree = 0, missed = 0, extra = 0, msTotal = 0, msMax = 0;
for (const id of ['21415', '46402', '46404', '46410', '46408', '46403', '46407', '46415', '52406']) {
  const f = `${dir}/${id}.txt`; if (!fs.existsSync(f)) continue;
  const text = fs.readFileSync(f, 'utf8');
  for (let h = 0; h <= 48; h += 2) {
    const ev = start + h * 3600;
    const full = analyseBuoy(parseDart(cut(text, ev)));
    const old = analyseBuoy(parseDart(cut(text, ev - 24 * 3600)));        // a day-old model, as the Worker would have
    if (!full || !old) continue;
    const newestFirst = cut(text, ev).split('\n').filter(l => l && l[0] !== '#').join('\n'); // NDBC files list newest first
    const t0 = performance.now();
    const fa = analyseFast(parseTail(newestFirst, 15), old.fastModel);
    const ms = performance.now() - t0; msTotal += ms; msMax = Math.max(msMax, ms);
    if (!fa) continue; n++;
    if (fa.watch === full.watch && fa.consecutive === full.consecutive) agree++; else if (full.watch && !fa.watch) missed++; else extra++;
  }
}
console.log(`fast vs full: ${n} cases, agree ${agree} (${(100 * agree / n).toFixed(1)}%), missed by fast ${missed}, extra by fast ${extra}`);
console.log(`fast check CPU in Node: avg ${(msTotal / n).toFixed(1)} ms, max ${msMax.toFixed(1)} ms per buoy`);

// End to end with fake network and storage: a big quake off Japan 5 hours ago.
const now = Date.now();
const kv = new Map(); let writes = 0;
const env = { ANOMALY_KV: { get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); writes++; } } };
const models = fs.existsSync('/tmp/cmp/buoys.json') ? fs.readFileSync('/tmp/cmp/buoys.json', 'utf8') : '{"buoys":{}}';
let fetched = [];
globalThis.fetch = async (url) => {
  fetched.push(String(url));
  if (url.includes('usgs.gov')) return Response.json({ features: [{ properties: { mag: 7.4, time: now - 5 * 3600e3 }, geometry: { coordinates: [142.4, 38.3, 20] } }] });
  if (url.includes('raw.githubusercontent')) return new Response(models);
  const id = String(url).match(/(\d{5})\.dart/)[1];
  return new Response(fs.readFileSync(`${dir}/${id}.txt`, 'utf8'));
};
const t0 = performance.now(); await worker._fast.fastLane(env); const ms = performance.now() - t0;
const live = JSON.parse(kv.get('live'));
console.log(`fast lane run: ${ms.toFixed(0)} ms wall, buoys checked: ${Object.keys(live.buoys).join(', ')}, KV writes ${writes}, requests ${fetched.length}`);
await worker._fast.fastLane(env);
console.log('second run right after (nothing changed) -> KV writes', writes);
// no quake -> nothing to do
globalThis.fetch = async (url) => (String(url).includes('usgs.gov') ? Response.json({ features: [] }) : new Response('x'));
kv.set('live', JSON.stringify({ generated: 0, buoys: {} })); writes = 0;
await worker._fast.fastLane(env); console.log('no quake -> KV writes', writes);
