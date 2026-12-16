// Backtest of the b-value Research view (js/analysis/bvalue.js).
//   node tools/backtest-bvalue.mjs <all.bin.gz> [T0=1990 T1=2010 T2=2025 BIG=6]
// 1. Places: map b with computeBValues from the quakes of [T0, T1) exactly as the site does, then count the independent
//    M<BIG>+ quakes of [T1, T2) (none within 100 km and a year after one at least as big) in each mapped 1-degree cell
//    against what that cell's own M4.7+ count predicts with one b for the whole world. By fifths of b, low to high.
// 2. Changes: does a b that dropped over the past 5 years come before more M<BIG>+ in the next 5 than the place's normal?
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { BVAL, akiB, computeBValues } from '../js/analysis/bvalue.js';

const Y = 365.25 * 86400e3, RAD = Math.PI / 180, yearMs = (y) => Date.UTC(y, 0, 1);
const path = process.argv[2];
if (!path) { console.error('usage: node tools/backtest-bvalue.mjs <all.bin.gz> [T0=1990 T1=2010 T2=2025 BIG=6]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const T0 = args.T0 ?? 1990, T1 = args.T1 ?? 2010, T2 = args.T2 ?? 2025, BIG = args.BIG ?? BVAL.BIG;
const D = decodeQuakes(gunzipSync(readFileSync(path)));
const all = [];
for (let i = 0; i < D.n; i++) if (D.depth[i] <= BVAL.MAX_DEPTH) all.push({ time: D.time[i], lat: D.lat[i], lon: D.lon[i], depth: D.depth[i], mag: Math.round(D.mag[i] * 10) / 10 });
const km = (a, b) => { const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };
const bigs = all.filter(q => q.mag >= BIG && q.time >= yearMs(1976));
const indep = bigs.filter((q, i) => !bigs.slice(Math.max(0, i - 500), i).some(p => p.mag >= q.mag && q.time - p.time < Y && km(p, q) < 100));
const cellKey = (lat, lon) => Math.floor(lat + 90) * 360 + ((Math.floor(lon + 180) % 360) + 360) % 360;

// 1. places
{
  const map = computeBValues(all, yearMs(T1), { ...BVAL, YEARS: T1 - T0 });
  const own = new Map(), obs = new Map();
  for (const q of all) if (q.time >= yearMs(T0) && q.time < yearMs(T1) && q.mag >= BVAL.MC) own.set(cellKey(q.lat, q.lon), (own.get(cellKey(q.lat, q.lon)) || 0) + 1);
  for (const q of indep) if (q.time >= yearMs(T1) && q.time < yearMs(T2)) obs.set(cellKey(q.lat, q.lon), (obs.get(cellKey(q.lat, q.lon)) || 0) + 1);
  const span = (T2 - T1) / (T1 - T0), dm = BIG - BVAL.MC;
  const rows = map.cells.map(([lat, lon, b]) => { const k = cellKey(lat, lon), r = ((own.get(k) || 0) + 0.01) * span; return { b, o: obs.get(k) || 0, eL: r * 10 ** (-b * dm), eG: r * 10 ** (-map.global * dm) }; });
  const N = rows.reduce((a, x) => a + x.o, 0), sL = rows.reduce((a, x) => a + x.eL, 0), sG = rows.reduce((a, x) => a + x.eG, 0);
  let gain = 0; for (const x of rows) { const l = x.eL * N / sL, g = x.eG * N / sG; gain += x.o * Math.log(l / g) - (l - g); }
  rows.sort((a, b) => a.b - b.b);
  const fifth = Math.ceil(rows.length / 5), out = [];
  for (let i = 0; i < 5; i++) { const s = rows.slice(i * fifth, (i + 1) * fifth); const o = s.reduce((a, x) => a + x.o, 0), e = s.reduce((a, x) => a + x.eG * N / sG, 0); out.push(`b ${s[0].b.toFixed(2)}-${s[s.length - 1].b.toFixed(2)}: ${o} vs ${e.toFixed(0)} (x${(o / e).toFixed(2)})`); }
  console.log(`Places: b mapped from ${T0}-${T1} (${map.cells.length} places, world b ${map.global}), independent M${BIG}+ in ${T1}-${T2}: ${N} in mapped places`);
  console.log(`  information gain over one b: ${(gain / N).toFixed(3)} per quake (x${Math.exp(gain / N).toFixed(2)})`);
  console.log('  by fifths of b, low to high, against one b: ' + out.join('; '));
}

// 2. changes
{
  const P = 5, H = 5, groups = { 'dropped 0.2+': [0, 0, 0], 'about the same': [0, 0, 0], 'rose 0.2+': [0, 0, 0] };
  const grid = new Map(); for (const q of all) { if (q.time < yearMs(1990)) continue; const k = Math.floor(q.lat) * 1000 + ((Math.floor(q.lon) % 360) + 360) % 360; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(q); }
  const near = (lat, lon, r) => { const out = [], dl = Math.ceil(r / 111) + 1, dk = Math.ceil(r / (111 * Math.max(0.1, Math.cos(lat * RAD)))) + 1;
    for (let a = Math.floor(lat) - dl; a <= Math.floor(lat) + dl; a++) for (let b = -dk; b <= dk; b++) { const g = grid.get(a * 1000 + (((Math.floor(lon) + b) % 360) + 360) % 360); if (g) for (const q of g) if (km({ lat, lon }, q) <= r) out.push(q); }
    return out; };
  const ind = new Set(indep);
  for (const T of [2000, 2005, 2010, 2015]) for (let lat = -88; lat < 90; lat += 2) for (let lon = -179; lon < 180; lon += 2) {
    const ring = near(lat, lon, BVAL.R_KM), t = yearMs(T), tp = yearMs(T - P);
    const before = akiB(ring.filter(q => q.time < tp && q.mag < BIG).map(q => q.mag)), recent = akiB(ring.filter(q => q.time >= tp && q.time < t && q.mag < BIG).map(q => q.mag));
    if (!before || !recent || before.n < BVAL.MIN_N || recent.n < BVAL.MIN_N) continue;
    const e = (ring.filter(q => q.time < t && ind.has(q)).length + 0.5) / (T - 1990) * H, o = ring.filter(q => q.time >= t && q.time < yearMs(T + H) && ind.has(q)).length;
    const d = recent.b - before.b, g = groups[d <= -0.2 ? 'dropped 0.2+' : d >= 0.2 ? 'rose 0.2+' : 'about the same'];
    g[0]++; g[1] += o; g[2] += e;
  }
  console.log(`Changes: b over the past ${P} years against before (2000, 2005, 2010, 2015), M${BIG}+ in the next ${H} years against the place's normal:`);
  for (const [k, [n, o, e]] of Object.entries(groups)) console.log(`  ${k}: ${n} place-times, ${o} vs ${e.toFixed(0)} (x${(o / e).toFixed(2)})`);
}
