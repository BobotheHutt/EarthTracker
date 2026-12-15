// Backtest of the hot-zone test (js/analysis/hot-zones.js) on real USGS history. Runs on GitHub (backtest-hot-zones.yml).
//   node tools/backtest-hot-zones.mjs [P_MAX values, comma separated] [world background.json]
//
// For each case it builds the background from the year before (same box, padded), then runs the test at the case's time
// (event cases: we expect a hot zone) or at 8 times a day apart (ordinary places: every hot zone is a false alarm). Both kinds
// of background count are tried: 'n' (triggered quakes removed) and 'nAll' (everything counted).
// With a world background.json (from build-background.mjs) it also runs the whole world at 8 times over the past 8 days.
import { readFileSync } from 'node:fs';
import { fetchCatalog } from './usgs-catalog.mjs';
import { buildBackground, prepareBackground } from '../js/analysis/background.js';
import { findHotZones } from '../js/analysis/hot-zones.js';

const PS = (process.argv[2] || '1e-4,1e-5,1e-6,1e-7').split(',').map(Number);
const WORLD = process.argv[3];
const H = 3600e3, DAY = 24 * H, PAD = 0.5;
const VARIANTS = ['n', 'nAll'];

// [name, [minLat, maxLat, minLon, maxLon], evaluation time (UTC), expect a hot zone?]
const CASES = [
  ['Yellowstone 2017 swarm', [44.3, 45.2, -111.5, -110.5], '2017-06-16T00:00Z', true],
  ['Ridgecrest 2019, after the M6.4', [35.3, 36.3, -118.1, -117.1], '2019-07-05T12:00Z', true],
  ['Ridgecrest 2019, 2 h after the M6.4', [35.3, 36.3, -118.1, -117.1], '2019-07-04T19:30Z', true],
  ['Kilauea 2018, lower East Rift swarm', [19.2, 19.7, -155.4, -154.7], '2018-05-03T18:00Z', true],
  ['Brawley 2012 swarm', [32.8, 33.2, -115.8, -115.3], '2012-08-26T20:00Z', true],
  ['Puerto Rico 2019-20, before the M6.4', [17.6, 18.3, -67.3, -66.4], '2019-12-29T12:00Z', true],
  ['Santorini-Amorgos 2025 swarm', [36.2, 37.0, 25.3, 26.2], '2025-02-03T12:00Z', true],
  ['Noto 2024, after the M7.5', [36.8, 37.9, 136.4, 137.8], '2024-01-02T00:00Z', true],
  ['The Geysers, ordinary days', [38.6, 39.0, -123.0, -122.6], '2024-03-15T00:00Z', false],
  ['Hawaii, ordinary days', [18.8, 20.4, -156.2, -154.7], '2023-09-01T00:00Z', false],
  ['California, ordinary days', [32, 42, -125, -114], '2024-10-01T00:00Z', false],
  ['Alaska, ordinary days', [55, 65, -160, -140], '2024-06-01T00:00Z', false],
  ['Oklahoma-Kansas, ordinary days', [34, 38, -100, -95], '2024-04-01T00:00Z', false],
  ['Chile, ordinary days', [-40, -18, -76, -66], '2024-05-01T00:00Z', false]
];

const boxOf = (b, pad) => ({ minlatitude: b[0] - pad, maxlatitude: b[1] + pad, minlongitude: b[2] - pad, maxlongitude: b[3] + pad });
const inBox = (z, b) => !b || (z.lat >= b[0] && z.lat <= b[1] && z.lon >= b[2] && z.lon <= b[3]);
const fmtZ = (z) => `${z.window} k=${z.k} exp=${z.expected.toFixed(2)} p=1e${z.log10p.toFixed(1)} M${z.maxMag.toFixed(1)} Mc${z.mc} @${z.lat.toFixed(2)},${z.lon.toFixed(2)} cells=${z.cells.length}`;
const score = {};
for (const v of VARIANTS) for (const p of PS) score[`${v} ${p}`] = { hit: 0, events: 0, false: 0, ordinary: 0 };
const summary = [];

async function runCase(name, b, times, expect, bgJson, live) {
  for (const v of VARIANTS) {
    const bg = prepareBackground(bgJson, v);
    for (const p of PS) {
      const s = score[`${v} ${p}`];
      let flagged = 0, top = null;
      for (const T of times) {
        const zones = findHotZones(live.filter(e => e.time > T - DAY && e.time <= T), T, bg, { P_MAX: p }).filter(z => inBox(z, b));
        if (zones.length) flagged++;
        if (!expect) s.false += zones.length;
        if (zones.length && (!top || zones[0].log10p < top.log10p)) top = zones[0];
        if (!expect && zones.length && p === PS[PS.length - 1]) console.log(`    false alarm (${v}, ${p}) at ${new Date(T).toISOString()}: ${zones.map(fmtZ).join(' | ')}`);
      }
      if (expect) { s.events++; if (flagged) s.hit++; } else s.ordinary += times.length;
      console.log(`  ${v.padEnd(4)} P<=${p}: ${expect ? (flagged ? 'HOT ' : 'miss') : `${flagged}/${times.length} times flagged`}${top ? '  top: ' + fmtZ(top) : ''}`);
    }
  }
}

for (const [name, b, when, expect] of CASES) {
  const T = Date.parse(when);
  // the background ends a week before an event case (the live one lags a day; a week keeps the case itself out of it),
  // and before the first of the 8 ordinary days
  const bgEnd = Math.floor((T - (expect ? 7 : 8) * DAY) / DAY) * DAY;
  const times = expect ? [T] : Array.from({ length: 8 }, (_, i) => T - i * DAY);
  let year, live;
  try {
    const t0 = Date.now();
    year = await fetchCatalog(bgEnd - 365 * DAY, bgEnd, boxOf(b, PAD));
    live = await fetchCatalog(Math.min(...times) - DAY, T + 1, boxOf(b, PAD));
    console.log(`\n## ${name} (${when}): background ${year.length} quakes, live ${live.length}, fetched in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) { console.log(`\n## ${name}: USGS unavailable (${e.message})`); continue; }
  const t1 = Date.now();
  const bgJson = buildBackground(year, bgEnd - 365 * DAY, bgEnd);
  console.log(`  background built in ${Date.now() - t1} ms: ${bgJson.triggered} of ${bgJson.quakes} triggered; Mc at centre ${prepareBackground(bgJson).mcAt((b[0] + b[1]) / 2, (b[2] + b[3]) / 2)}`);
  await runCase(name, b, times, expect, bgJson, live);
}

if (WORLD) {
  const bgJson = JSON.parse(readFileSync(WORLD, 'utf8'));
  const T = bgJson.end;   // the world background ends today 00:00 UTC; these 8 days are inside it (in-sample, so a bit kind)
  const times = Array.from({ length: 8 }, (_, i) => T - i * DAY);
  const live = await fetchCatalog(T - 9 * DAY, T + 1);
  console.log(`\n## Whole world, 8 days to ${new Date(T).toISOString()} (${live.length} quakes)`);
  for (const v of VARIANTS.filter(x => bgJson[x])) {   // the published file carries only nAll
    const bg = prepareBackground(bgJson, v);
    for (const p of PS) {
      const counts = [], t0 = Date.now();
      const seen = new Map();
      for (const t of times) {
        const zones = findHotZones(live.filter(e => e.time > t - DAY && e.time <= t), t, bg, { P_MAX: p });
        counts.push(zones.length);
        for (const z of zones) if (!seen.has(z.id) || z.log10p < seen.get(z.id).log10p) seen.set(z.id, z);
      }
      console.log(`  ${v.padEnd(4)} P<=${p}: zones per day ${counts.join(',')} (${((Date.now() - t0) / times.length).toFixed(0)} ms each)`);
      if (p === PS[PS.length - 1] || p === 1e-6) for (const z of [...seen.values()].sort((a, c) => a.log10p - c.log10p).slice(0, 25)) console.log(`      ${fmtZ(z)}`);
      summary.push(`| world ${v} | ${p} | ${counts.join(', ')} |`);
    }
  }
}

console.log('\n## Score (event cases with a hot zone; hot zones on ordinary days)');
const rows = [];
for (const [k, s] of Object.entries(score)) { const line = `${k.padEnd(12)} events ${s.hit}/${s.events}, false alarms ${s.false} in ${s.ordinary} place-days`; console.log(line); rows.push(`| ${k} | ${s.hit}/${s.events} | ${s.false} in ${s.ordinary} |`); }
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Hot-zone backtest\n\n| counts, P_MAX | events found | false alarms |\n|---|---|---|\n${rows.join('\n')}\n` +
    (summary.length ? `\n| world | P_MAX | zones per day |\n|---|---|---|\n${summary.join('\n')}\n` : ''));
}
