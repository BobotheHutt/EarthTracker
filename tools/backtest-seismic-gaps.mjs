// Backtest of the Seismic gaps Research view (js/analysis/seismic-gaps.js).
//   node tools/backtest-seismic-gaps.mjs <all.bin.gz> [BIG=7 H=10 BUF_KM=50 TEST_FROM=1975 UNTIL=2025]
// The map frozen at the start of TEST_FROM, +5, ...: for each place, how long since a big quake last reached it, and
// did one reach it in the next H years? By group, with what each place's own M5.5+ rate would give.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { GAPS, testGaps } from '../js/analysis/seismic-gaps.js';

const path = process.argv[2];
if (!path) { console.error('usage: node tools/backtest-seismic-gaps.mjs <all.bin.gz> [BIG=7 H=10 BUF_KM=50 TEST_FROM=1975 UNTIL=2025]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const { UNTIL = 2025, ...set } = args, o = { ...GAPS, ...set };
const D = decodeQuakes(gunzipSync(readFileSync(path)));
const quakes = [];
for (let i = 0; i < D.n; i++) quakes.push({ time: D.time[i], lat: D.lat[i], lon: D.lon[i], depth: D.depth[i], mag: D.mag[i] });
const r = testGaps(quakes, Date.UTC(UNTIL, 0, 1), o);
const names = [`0-${o.EDGES[0]} years`, `${o.EDGES[0]}-${o.EDGES[1]} years`, `${o.EDGES[1]}-${o.EDGES[2]} years`, `${o.EDGES[2]}+ years`, `none since ${o.FROM}`];
console.log(`M${o.BIG}+ reaching a place in the ${o.H} years after ${r.years.join(', ')}, by how long since one last did:`);
r.groups.forEach((g, i) => console.log(`  ${names[i].padEnd(16)} ${String(g.n).padStart(5)} place-times, ${(100 * g.hit / Math.max(1, g.n)).toFixed(1).padStart(5)}% had one; ${g.hit} against ${g.expected} from their own M${o.MID}+ rate (x${(g.hit / Math.max(0.1, g.expected)).toFixed(2)})`));
