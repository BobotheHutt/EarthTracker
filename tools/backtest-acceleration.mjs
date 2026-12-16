// Backtest of the Accelerating energy Research view (js/analysis/acceleration.js).
//   node tools/backtest-acceleration.mjs <all.bin.gz> [R_KM=200 YEARS=15 BIG=7 H=5 TEST_FROM=1995 RECENT_Y=2 UNTIL=2026]
// Forward: the map frozen every year; by group of curvature C, how often an M<BIG>+ came within R_KM in the next H years,
// against each place's count over the window, and the accelerating ones against steady places as busy over the last RECENT_Y years. Before: C up to the day before each
// M<BIG>+ quake, against all places and times.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { ACCEL, counted, testAccel } from '../js/analysis/acceleration.js';

const path = process.argv[2];
if (!path) { console.error('usage: node tools/backtest-acceleration.mjs <all.bin.gz> [R_KM=200 YEARS=15 BIG=7 H=5 TEST_FROM=1995 RECENT_Y=2 UNTIL=2026]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const { UNTIL = 2026, ...set } = args, o = { ...ACCEL, ...set };
const D = decodeQuakes(gunzipSync(readFileSync(path)));
const quakes = [];
for (let i = 0; i < D.n; i++) quakes.push({ time: D.time[i], lat: D.lat[i], lon: D.lon[i], depth: D.depth[i], mag: D.mag[i] });
const r = testAccel(counted(quakes, o).filter(q => q.time >= Date.UTC(o.FROM, 0, 1)), Date.UTC(UNTIL, 0, 1), o);
const names = [`C < ${o.EDGES[0]}`, ...o.EDGES.slice(1).map((e, i) => `C ${o.EDGES[i]}-${e}`), `C ${o.EDGES[o.EDGES.length - 1]}+`];
console.log(`M${o.BIG}+ within ${o.R_KM} km in the ${o.H} years after each year ${r.years[0]}-${r.years[r.years.length - 1]} (M${o.MIN_MAG}+ over ${o.YEARS} years before):`);
r.groups.forEach((g, i) => console.log(`  ${names[i].padEnd(12)} ${(100 * g.share).toFixed(1).padStart(5)}% of place-times, ${(100 * g.hit / Math.max(1, g.n)).toFixed(1).padStart(5)}% had one; ${g.hit} against ${g.byWindow} from the window's count (x${(g.hit / Math.max(0.1, g.byWindow)).toFixed(2)})`));
console.log(`Accelerating places (C under ${o.ACCEL_C}): ${r.vsBusy.hit} against ${r.vsBusy.expected} at steady places with as many M${o.MIN_MAG}+ in the last ${o.RECENT_Y} years (x${(r.vsBusy.hit / r.vsBusy.expected).toFixed(2)})`);
console.log(`Before ${r.before.n} M${o.BIG}+ quakes: ` + r.before.groups.map((n, i) => `${names[i]} ${(100 * n / r.before.n).toFixed(1)}% (all place-times ${(100 * r.groups[i].share).toFixed(1)}%)`).join('; '));
