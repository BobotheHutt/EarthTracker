// Builds buoys.json: our tide-corrected analysis of every DART buoy, computed on GitHub's machines (no CPU limits there)
// by .github/workflows/buoys.yml every few minutes. The page reads this one small file so every buoy dot has a real colour
// the moment the map draws; the full per-buoy relay is still used for the fast-recording chart and as a fallback.
import { writeFileSync } from 'node:fs';
import { parseDart, analyseBuoy } from '../js/analysis/tide.js';
import { DART_STATIONS } from '../js/feeds/dart-stations.js';

const BASE = process.env.DART_BASE || 'https://www.ndbc.noaa.gov/data/realtime2/';
const SUFFIX = process.env.DART_SUFFIX ?? '.dart';
const OUT = process.argv[2] || 'buoys.json';
const r2 = (n) => Math.round(n * 100) / 100;

async function one(b) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE}${b.id}${SUFFIX}`, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const a = analyseBuoy(parseDart(await res.text()));
      if (!a) return null;
      return {
        latest: { t: a.latest.t, heightM: a.latest.heightM, residualCm: r2(a.latest.residualCm) },
        endT: a.endT, threshold: r2(a.threshold), sigma: r2(a.sigma), p999: r2(a.p999), peak: r2(a.peak),
        consecutive: a.consecutive, watch: a.watch, fitPoints: a.fitPoints, spanDays: r2(a.spanDays),
        series: a.series.map(p => ({ t: p.t, cm: r2(p.cm) })),
        fm: a.fastModel,
        event: a.event ? { from: a.event.from, to: a.event.to, samples: a.event.samples, peakCm: r2(a.event.peakCm) } : null
      };
    } catch (e) { if (attempt === 2) { console.error(b.id, String(e)); return undefined; } await new Promise(r => setTimeout(r, 1500)); }
  }
}

const buoys = {};
let next = 0, ok = 0, fail = 0;
await Promise.all([1, 2, 3, 4].map(async () => {
  while (next < DART_STATIONS.length) {
    const b = DART_STATIONS[next++];
    const a = await one(b);
    if (a === undefined) { fail++; continue; }      // network trouble: leave it out so the page falls back for this buoy
    buoys[b.id] = a;                                // null = NOAA has no usable data for it
    if (a) ok++;
  }
}));
if (ok < 10) { console.error('Too few buoys succeeded (' + ok + '), not publishing'); process.exit(1); }
writeFileSync(OUT, JSON.stringify({ generated: Date.now(), buoys }));
console.log(`buoys.json: ${ok} analysed, ${Object.keys(buoys).length - ok} no data, ${fail} failed`);
