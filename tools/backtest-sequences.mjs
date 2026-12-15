// Backtest of the sequence finder (js/analysis/sequences.js) on real USGS history: known swarms, known aftershock sequences,
// ordinary days in busy places, and one whole day worldwide (for speed). Runs on GitHub (.github/workflows/backtest-sequences.yml),
// because it needs the USGS catalogue.   node tools/backtest-sequences.mjs [log10 cut-offs, comma separated]
//
// For each case it takes the 24 hours of quakes (every magnitude) before the evaluation time, plus M4.5+ from the week before as
// context (possible mainshocks), runs the finder at several link cut-offs, and prints what it found next to what we expect.
import { findSequences, linkParents, SEQ } from '../js/analysis/sequences.js';

const CUTS = (process.argv[2] || '-5.5,-5,-4.5,-4').split(',').map(Number);
const UA = { 'user-agent': 'EarthTracker-backtest (+https://earthtracker.net)' };
const H = 3600e3;

// [name, [minLat, maxLat, minLon, maxLon] or null for the world, evaluation time (UTC), expected label of the biggest sequence]
const CASES = [
  ['Yellowstone 2017 swarm (Maple Creek)', [44.3, 45.2, -111.5, -110.5], '2017-06-16T00:00Z', 'swarm'],
  ['Yellowstone 2017 swarm, day of its M4.4', [44.3, 45.2, -111.5, -110.5], '2017-06-16T12:00Z', 'swarm'],
  ['Ridgecrest 2019, after the M6.4', [35.3, 36.3, -118.1, -117.1], '2019-07-05T12:00Z', 'aftershocks'],
  ['Ridgecrest 2019, after the M7.1', [35.3, 36.3, -118.1, -117.1], '2019-07-06T12:00Z', 'aftershocks'],
  ['Ridgecrest 2019, day 2 after the M7.1', [35.3, 36.3, -118.1, -117.1], '2019-07-08T00:00Z', 'aftershocks'],
  ['Kilauea 2018, lower East Rift swarm', [19.2, 19.7, -155.4, -154.7], '2018-05-03T18:00Z', 'swarm'],
  ['Kilauea 2018, after the M6.9', [19.2, 19.7, -155.4, -154.7], '2018-05-05T12:00Z', 'aftershocks'],
  ['Brawley 2012 swarm (M5.4 and M5.5)', [32.8, 33.2, -115.8, -115.3], '2012-08-27T06:00Z', 'swarm'],
  ['Puerto Rico 2020, after the M6.4', [17.6, 18.3, -67.3, -66.4], '2020-01-07T20:00Z', 'aftershocks'],
  ['Santorini-Amorgos 2025 swarm', [36.2, 37.0, 25.3, 26.2], '2025-02-06T12:00Z', 'swarm'],
  ['Noto 2024, after the M7.5', [36.8, 37.9, 136.4, 137.8], '2024-01-02T00:00Z', 'aftershocks'],
  ['The Geysers, ordinary day', [38.6, 39.0, -123.0, -122.6], '2024-03-15T00:00Z', null],
  ['Hawaii, ordinary day', [18.8, 20.4, -156.2, -154.7], '2023-09-01T00:00Z', null],
  ['California, ordinary day', [32, 42, -125, -114], '2024-10-01T00:00Z', null],
  ['Whole world, one day', null, '2026-12-14T00:00Z', null]
];

async function usgs(params) {
  const url = 'https://earthquake.usgs.gov/fdsnws/event/1/query?' + new URLSearchParams({ format: 'geojson', orderby: 'time-asc', limit: '20000', ...params });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(90000) });
      if (r.status === 204) return [];
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return ((await r.json()).features || []).filter(f => Number.isFinite(f.properties.mag)).map(f => ({
        id: f.id, mag: f.properties.mag, place: f.properties.place, time: f.properties.time,
        lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2]
      }));
    } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); }
  }
}
const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
const box = (b, pad = 0) => b ? { minlatitude: b[0] - pad, maxlatitude: b[1] + pad, minlongitude: b[2] - pad, maxlongitude: b[3] + pad } : {};
const fmt = (s) => `${s.type}${s.active ? '*' : ''} n=${s.n} (<M1 ${s.nBelowM1}) max M${s.maxMag.toFixed(1)} main M${s.main.mag.toFixed(1)}${s.main.inWindow ? '' : ' (context)'} gap ${s.gap === null ? '-' : s.gap.toFixed(1)} after ${(100 * s.fracAfter).toFixed(0)}%`;

const summary = [];
let score = Object.fromEntries(CUTS.map(c => [c, { right: 0, of: 0, quietSeqs: 0 }]));
for (const [name, b, when, expect] of CASES) {
  const T = Date.parse(when);
  let live, context;
  try {
    live = await usgs({ starttime: iso(T - 24 * H), endtime: iso(T), ...box(b) });
    context = await usgs({ starttime: iso(T - 8 * 24 * H), endtime: iso(T), minmagnitude: '4.5', ...box(b, 1) });
  } catch (e) { console.log(`\n## ${name}: USGS unavailable (${e})`); continue; }
  console.log(`\n## ${name}  (${when}, ${live.length} quakes in 24 h, ${live.filter(q => q.mag < 1).length} below M1; ${context.length} M4.5+ context)`);
  // where the nearest-neighbour distances fall: a dip between two humps is where the cut-off belongs
  const { logEta } = linkParents(live.concat(context.filter(c => !live.some(l => l.id === c.id))));
  const bins = new Map(); for (const v of logEta) if (Number.isFinite(v)) { const k = Math.floor(v * 2) / 2; bins.set(k, (bins.get(k) || 0) + 1); }
  console.log('  log10(eta) histogram: ' + [...bins.keys()].sort((x, y) => x - y).map(k => `${k}:${bins.get(k)}`).join(' '));
  for (const cut of CUTS) {
    const t0 = performance.now();
    const seqs = findSequences(live, T, { LOG_ETA0: cut, context });
    const ms = performance.now() - t0;
    const top = seqs.slice().sort((a, b) => b.n - a.n)[0];
    const verdict = expect ? (top && top.type === expect ? 'RIGHT' : 'WRONG') : `${seqs.length} sequence(s), ${seqs.filter(s => s.type === 'swarm').length} labelled swarm`;
    if (expect) { score[cut].of++; if (verdict === 'RIGHT') score[cut].right++; } else if (b) score[cut].quietSeqs += seqs.length;
    console.log(`  cut ${cut}: ${seqs.length} sequence(s) in ${ms.toFixed(0)} ms -> ${verdict}${expect ? ` (expected ${expect})` : ''}`);
    seqs.slice(0, 4).forEach(s => console.log('     ' + fmt(s)));
    summary.push(`| ${name} | ${cut} | ${expect || '-'} | ${top ? fmt(top) : 'none'} | ${verdict} | ${seqs.length} | ${ms.toFixed(0)} |`);
  }
}
console.log('\n## Score per cut-off');
for (const c of CUTS) console.log(`  cut ${c}: ${score[c].right}/${score[c].of} known sequences labelled right; ${score[c].quietSeqs} sequences on the ordinary regional days`);
console.log(`\n(defaults: ${JSON.stringify(SEQ)})`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['## Sequence finder backtest', '', '| Case | Cut | Expected | Biggest sequence | Verdict | Sequences | ms |', '|---|---|---|---|---|---|---|', ...summary, '',
    ...CUTS.map(c => `* cut ${c}: ${score[c].right}/${score[c].of} right, ${score[c].quietSeqs} sequences on ordinary days`)].join('\n') + '\n');
}
