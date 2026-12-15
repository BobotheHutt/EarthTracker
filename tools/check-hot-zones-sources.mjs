// Do hot zones work across catalogues? Replays the last 14 days in several countries and runs the hot-zone test every 3 hours:
//   old  one USGS background, every quake counted against it (before Dec 2026)
//   new  one background per catalogue, each catalogue counted against its own past (hot-zones.js)
// The backgrounds are built from the year BEFORE the replayed days, so the days tested aren't part of "normal".
// Runs on GitHub (check-hot-zones-sources.yml), which can reach the agencies. Publishes nothing.
import fs from 'node:fs';
import { buildBackground, prepareBackground, prepareBackgrounds, BG } from '../js/analysis/background.js';
import { findHotZones } from '../js/analysis/hot-zones.js';
import { mergeCatalogues } from '../js/feeds/seismic-feeds.js';
import { SOURCES } from './source-history.mjs';

const H = 3600e3, DAY = 24 * H, NOW = Math.floor(Date.now() / H) * H;
const EVAL_DAYS = 14, evalStart = NOW - EVAL_DAYS * DAY, bgEnd = evalStart - DAY;   // a day of gap: the 24 h window looks back
const REGIONS = [
  // name, [minLat, maxLat, minLon, maxLon], catalogues there
  ['Japan', [24, 46, 122, 149], ['USGS', 'EMSC', 'JMA']],
  ['Italy', [36, 47.5, 6, 19], ['USGS', 'EMSC', 'INGV']],
  ['Greece', [34, 42, 19, 30], ['USGS', 'EMSC', 'NOA']],
  ['New Zealand', [-48, -34, 165, 179.9], ['USGS', 'EMSC', 'GeoNet']],
  ['France and Switzerland', [42, 51, -5, 10.5], ['USGS', 'EMSC', 'RéNaSS', 'SED']],
  ['Mexico', [14, 33, -118, -86], ['USGS', 'EMSC', 'SSN']],
  ['India and neighbours', [6, 40, 60, 100], ['USGS', 'EMSC', 'NCS']],
  ['California', [32, 42, -125, -114], ['USGS', 'EMSC']],
];
const inBox = (q, b) => q.lat >= b[0] && q.lat <= b[1] && q.lon >= b[2] && q.lon <= b[3];
const days = { NOA: 90, JMA: 330 };                       // NOA serves ~1000 quakes per slow request; JMA keeps 365 days of files
const need = [...new Set(REGIONS.flatMap(r => r[2]))];
const hist = {}, live = {};
for (const name of need) {
  const t0 = Date.now(), [, load] = SOURCES[name];
  try {
    if (name === 'SSN') { live.SSN = await load(); hist.SSN = null; }   // only the last 3 days exist: no background
    else {
      const bgStart = bgEnd - (days[name] || 365) * DAY;
      const all = await load(bgStart, NOW);
      hist[name] = { start: bgStart, quakes: all.filter(q => q.time < bgEnd) };
      live[name] = all.filter(q => q.time >= evalStart - DAY);
    }
    console.log(`${name}: ${hist[name]?.quakes.length ?? 0} history, ${live[name].length} recent, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) { console.log(`${name}: FAILED ${e.message}`); }
}

const summary = [];
for (const [region, box, cats] of REGIONS) {
  const have = cats.filter(c => live[c]);
  const bgs = {};
  for (const c of have) if (hist[c]) { const { v, cell, block, ...e } = buildBackground(hist[c].quakes.filter(q => inBox(q, box)), hist[c].start, bgEnd, { decluster: false }); bgs[c] = e; }
  const multi = prepareBackgrounds({ v: 2, cell: BG.CELL, block: BG.BLOCK, sources: bgs });
  const old = prepareBackground({ v: 1, cell: BG.CELL, block: BG.BLOCK, ...bgs.USGS });
  // the live list as the page builds it: merged in the page's order of preference, each quake remembering who listed it
  const order = ['USGS', 'INGV', 'IMO', 'GeoNet', 'RéNaSS', 'SED', 'KNMI', 'BGS', 'NRCan', 'JMA', 'NOA', 'SSN', 'NCS', 'EMSC'].filter(c => have.includes(c));
  const merged = mergeCatalogues(order.map(c => live[c].filter(q => inBox(q, box)).map(q => ({ ...q, source: c }))));
  const res = {};
  for (const [label, bg] of [['old', old], ['new', multi]]) {
    const zd = new Map();
    for (let t = evalStart; t <= NOW; t += 3 * H) for (const z of findHotZones(merged, t, bg).filter(z => inBox(z, box))) {
      const key = `${z.id}|${new Date(t).toISOString().slice(0, 10)}`;
      if (!zd.has(key) || z.log10p < zd.get(key).log10p) zd.set(key, z);
    }
    res[label] = zd;
  }
  const mcs = Object.fromEntries(Object.keys(bgs).map(c => [c, multi.sources.get(c).mcAt((box[0] + box[1]) / 2, (box[2] + box[3]) / 2)]));
  console.log(`\n## ${region}: catalogues ${have.join(', ')}; merged quakes ${merged.length}; Mc at the centre ${JSON.stringify(mcs)}; burstiness r ${JSON.stringify(Object.fromEntries(Object.entries(bgs).map(([c, e]) => [c, e.r ?? null])))}`);
  for (const label of ['old', 'new']) {
    console.log(`   ${label}: ${res[label].size} hot-zone place-days`);
    for (const [k, z] of [...res[label]].slice(0, 30)) {
      const src = {}; for (const e of z.events) for (const c of Object.keys(e.cats || {})) src[c] = (src[c] || 0) + 1;
      console.log(`     ${k.split('|')[1]} @${z.lat.toFixed(2)},${z.lon.toFixed(2)} ${z.window} ${z.source || 'all'} k=${z.k} expected=${z.expected.toFixed(2)} p=1e${z.log10p.toFixed(1)} Mc${z.mc} maxM${z.maxMag} listed by ${JSON.stringify(src)}`);
    }
  }
  summary.push(`${region}: ${res.old.size} hot-zone place-days before, ${res.new.size} now, over ${EVAL_DAYS} days (catalogues: ${have.join(', ')})`);
}
console.log('\n## SUMMARY\n' + summary.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Hot zones, one background per catalogue\n\n' + summary.map(s => `- ${s}`).join('\n') + '\n');
