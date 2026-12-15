// Do the national networks make hot zones fire where nothing unusual is happening? The background ("normal") rates come from
// a year of USGS data only, while the map now also gets JMA, NOA, PHIVOLCS and SSN. This replays recent days in each country
// and runs the hot-zone test every 3 hours, once with the old sources (USGS + EMSC) and once with the national network added.
// Runs on GitHub (check-hot-zones-sources.yml), which can reach the agencies. Publishes nothing.
import fs from 'node:fs';
import vm from 'node:vm';
import { fetchCatalog } from './usgs-catalog.mjs';
import { prepareBackground } from '../js/analysis/background.js';
import { findHotZones } from '../js/analysis/hot-zones.js';
import { mergeCatalogues } from '../js/feeds/seismic-feeds.js';
import { parseFdsnText, parseJmaHypo } from '../js/feeds/national-quakes.js';

const H = 3600e3, DAY = 24 * H, NOW = Date.now();
const W = vm.runInThisContext(fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parsePhilippines, PHIVOLCS_PAGE, parseMexico, SSN_PAGE });');
const bgJson = await (await fetch('https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-background/background.json')).json();
const bg = prepareBackground(bgJson);
console.log(`background: ${new Date(bgJson.start).toISOString().slice(0, 10)} to ${new Date(bgJson.end).toISOString().slice(0, 10)}`);

const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
const tag = (list, source) => list.map(q => ({ ...q, source }));
async function emsc(b, start) {
  const u = `https://www.seismicportal.eu/fdsnws/event/1/query?format=text&limit=20000&starttime=${iso(start)}&minlat=${b[0]}&maxlat=${b[1]}&minlon=${b[2]}&maxlon=${b[3]}`;
  const r = await fetch(u); return r.status === 204 ? [] : parseFdsnText(await r.text());
}
const jstDay = (ms) => new Date(ms + 9 * H).toISOString().slice(0, 10).replace(/-/g, '');
async function jma(start) {
  const out = [];
  for (let t = start; t < NOW + DAY; t += DAY) {
    const d = jstDay(t), r = await fetch(`https://www.jma.go.jp/bosai/hypo/data/${d.slice(0, 4)}/${d.slice(4, 6)}/hypo${d}.geojson`);
    if (r.ok) out.push(...parseJmaHypo(await r.json())); else console.log(`  JMA ${d}: HTTP ${r.status}`);
  }
  return out;
}
const noa = async (start) => parseFdsnText(await (await fetch(`https://eida.gein.noa.gr/fdsnws/event/1/query?format=text&starttime=${iso(start)}`, { signal: AbortSignal.timeout(120000) })).text());

const REGIONS = [
  ['Japan', [24, 46, 122, 149], 14, 'JMA', jma],
  ['Greece', [34, 42, 19, 30], 14, 'NOA', noa],
  ['Philippines', [4, 21, 116, 128], 1, 'PHIVOLCS', async () => W.parsePhilippines(await (await fetch(W.PHIVOLCS_PAGE)).text())],
  ['Mexico', [14, 33, -118, -86], 3, 'SSN', async () => W.parseMexico(await (await fetch(W.SSN_PAGE)).text())],
];
const inBox = (q, b) => q.lat >= b[0] && q.lat <= b[1] && q.lon >= b[2] && q.lon <= b[3];
const summary = [];
for (const [name, b, days, natName, load] of REGIONS) {
  const start = NOW - days * DAY - DAY;   // a day of lead-in for the first 24-hour window
  const box = { minlatitude: b[0], maxlatitude: b[1], minlongitude: b[2], maxlongitude: b[3] };
  const retry = async (f) => { for (let i = 1; ; i++) { try { return await f(); } catch (e) { console.log(`  ${natName} try ${i}: ${e.cause?.code || e.message}`); if (i === 4) return null; await new Promise(r => setTimeout(r, 5000)); } } };
  const [usgs, eu, nat] = await Promise.all([fetchCatalog(start, NOW, box), emsc(b, start), retry(() => load(start))]);
  if (!nat) { summary.push(`${name}: ${natName} could not be read`); continue; }
  const natIn = nat.filter(q => inBox(q, b) && q.time >= start).map((q, i) => ({ ...q, id: `${natName}-${q.id || i}` }));
  const oldL = mergeCatalogues([tag(usgs, 'USGS'), tag(eu, 'EMSC')]);
  const newL = mergeCatalogues([tag(usgs, 'USGS'), tag(natIn, natName), tag(eu, 'EMSC')]);
  const mcs = [...new Set(natIn.map(q => bg.mcAt(q.lat, q.lon)))].sort((a, c) => a - c);
  console.log(`\n## ${name}: USGS ${usgs.length}, EMSC ${eu.length}, ${natName} ${natIn.length} (at or above the local size cut-off: ${natIn.filter(q => q.mag >= bg.mcAt(q.lat, q.lon)).length}); cut-offs used there: M${mcs.join(', M')}`);
  console.log(`   merged: old ${oldL.length}, new ${newL.length}; above cut-off: old ${oldL.filter(q => q.mag >= bg.mcAt(q.lat, q.lon)).length}, new ${newL.filter(q => q.mag >= bg.mcAt(q.lat, q.lon)).length}`);
  const res = {};
  for (const [label, list] of [['old', oldL], ['new', newL]]) {
    const zoneDays = new Map();   // "zone id|day" -> zone
    for (let t = NOW - days * DAY; t <= NOW; t += 3 * H) {
      for (const z of findHotZones(list, t, bg).filter(z => inBox(z, b))) {
        const key = `${z.id}|${new Date(t).toISOString().slice(0, 10)}`;
        if (!zoneDays.has(key) || z.log10p < zoneDays.get(key).log10p) zoneDays.set(key, z);
      }
    }
    res[label] = zoneDays;
    console.log(`   ${label}: ${zoneDays.size} hot-zone place-days in ${days} day(s)`);
    for (const [k, z] of [...zoneDays].slice(0, 25)) {
      const src = {}; for (const e of z.events) src[e.source] = (src[e.source] || 0) + 1;
      console.log(`     ${k.split('|')[1]} @${z.lat.toFixed(2)},${z.lon.toFixed(2)} ${z.window} k=${z.k} expected=${z.expected.toFixed(2)} p=1e${z.log10p.toFixed(1)} Mc${z.mc} maxM${z.maxMag} sources ${JSON.stringify(src)}`);
    }
  }
  const onlyNew = [...res.new.keys()].filter(k => !res.old.has(k));
  summary.push(`${name}: ${res.old.size} place-days with the old sources, ${res.new.size} with ${natName} added (${onlyNew.length} only with ${natName}) over ${days} day(s)`);
}
console.log('\n## SUMMARY\n' + summary.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Hot zones with the national networks\n\n' + summary.map(s => `- ${s}`).join('\n') + '\n');
