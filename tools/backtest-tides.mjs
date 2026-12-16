// Backtest of the Tides & full moons Research view (js/analysis/earth-tides.js).
//   node tools/backtest-tides.mjs <all.bin.gz> [MIN_MAG=5 MAX_DEPTH=70 FROM=1976 BIG=7 UNTIL=2026]
// The Moon's phase and the local Earth tide's phase at each mainshock, with Schuster's test (p: how often phases at least
// this lined up come by chance).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { TIDES, testTides, PHASE_NAMES } from '../js/analysis/earth-tides.js';

const path = process.argv[2];
if (!path) { console.error('usage: node tools/backtest-tides.mjs <all.bin.gz> [MIN_MAG=5 MAX_DEPTH=70 FROM=1976 BIG=7 UNTIL=2026]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const { UNTIL = 2026, ...set } = args, o = { ...TIDES, ...set };
const D = decodeQuakes(gunzipSync(readFileSync(path)));
const quakes = [];
for (let i = 0; i < D.n; i++) quakes.push({ time: D.time[i], lat: D.lat[i], lon: D.lon[i], depth: D.depth[i], mag: D.mag[i] });
const r = testTides(quakes, Date.UTC(UNTIL, 0, 1), o);
const s = (x) => `p ${x.p}, lined up ${(100 * x.strength).toFixed(2)}% toward ${x.peak} degrees`;
const rel = (b) => b.map(x => (x / (b.reduce((a, y) => a + y, 0) / b.length)).toFixed(2)).join(' ');
console.log(`Moon phase at ${r.moon.n} M${o.MIN_MAG}+ mainshocks since ${o.FROM}: ${s(r.moon)}; spring-neap ${s(r.moon.fortnight)}`);
console.log(`  ${PHASE_NAMES.join(', ')} (1 = even): ${rel(r.moon.bins)}`);
console.log(`Moon phase at ${r.big.n} M${o.BIG}+ mainshocks since ${o.BIG_FROM}: ${s(r.big)}; within 1.8 days of full moon ${(100 * r.big.nearFull / r.big.n).toFixed(1)}%, new moon ${(100 * r.big.nearNew / r.big.n).toFixed(1)}% (even 12.5%)`);
console.log(`  by phase: ${rel(r.big.bins)}`);
console.log(`Local tide at ${r.tide.n}: ${s(r.tide)}; within 30 degrees of high tide ${(100 * r.tide.nearHigh / r.tide.n).toFixed(2)}% (even 16.67%)`);
console.log(`  12ths from low tide, rising, high, falling: ${rel(r.tide.bins)}`);
console.log(`  before 2001: ${s(r.tide.halves[0])}; 2001 on: ${s(r.tide.halves[1])}`);
