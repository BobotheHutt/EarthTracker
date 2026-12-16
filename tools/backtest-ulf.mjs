// Backtest of the ULF signals Research view (js/analysis/ulf.js): every night since FROM at the USGS observatories with
// quakes nearby (ULF.STATIONS), scored the way the studies do, then: did M5+ quakes within 150 km follow anomalous nights
// more often than any nights?
//   node tools/backtest-ulf.mjs <cache dir> <all.bin.gz> [current.bin.gz] [FROM=2013 TO=2026 SIGMA=2 R_KM=150 AFTER_D=30 MIN_MAG=5]
// The nightly numbers are kept in <cache dir>/<station>.jsonl (fetching them takes a few hours); later runs only score.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { ULF, scoreNights, nearQuakes, testStation } from '../js/analysis/ulf.js';
import { fetchNight, fetchKp, nightKp, pool } from './ulf-fetch.mjs';

const [dir, allPath, curPath] = process.argv.slice(2).filter(a => !a.includes('='));
if (!dir || !allPath) { console.error('usage: node tools/backtest-ulf.mjs <cache dir> <all.bin.gz> [current.bin.gz] [FROM=2013 ...]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(2).filter(a => a.includes('=')).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const { FROM = 2013, TO = 2026, NOFETCH = 0, ...set } = args, o = { ...ULF, ...set };
const DAY = 864e5, from = Date.UTC(FROM, 0, 1), to = Math.min(Date.UTC(TO, 11, 31), Math.floor(Date.now() / DAY) * DAY - DAY);
fs.mkdirSync(dir, { recursive: true });

// 1. the nightly numbers (all stations at once, a few requests at a time)
const jobs = [];
for (const st of o.STATIONS) {
  const f = path.join(dir, `${st.code}.jsonl`);
  const have = new Set(fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l).day) : []);
  for (let d = from; d <= to; d += DAY) if (!have.has(d)) jobs.push({ st, d, f });
}
if (!NOFETCH && jobs.length) {
  console.log(`fetching ${jobs.length} station-nights`);
  let done = 0; const t0 = Date.now();
  await pool(jobs, 8, async ({ st, d, f }) => {
    const r = await fetchNight(st, d, o);
    if (r !== undefined) fs.appendFileSync(f, JSON.stringify(r) + '\n');
    if (++done % 500 === 0) console.log(`  ${done}/${jobs.length}, ${((Date.now() - t0) / done).toFixed(0)} ms each`);
  });
}
// 2. Kp and the catalogue
const kpFile = path.join(dir, 'kp.json');
let kp;
if (fs.existsSync(kpFile) && JSON.parse(fs.readFileSync(kpFile)).to >= to) kp = new Map(JSON.parse(fs.readFileSync(kpFile)).kp);
else { kp = await fetchKp(from - 60 * DAY, to + DAY); fs.writeFileSync(kpFile, JSON.stringify({ to, kp: [...kp] })); }
const quakes = [];
for (const p of [allPath, curPath].filter(Boolean)) { const d = decodeQuakes(zlib.gunzipSync(fs.readFileSync(p))); for (let i = 0; i < d.n; i++) quakes.push({ time: d.time[i], lat: d.lat[i], lon: d.lon[i], depth: d.depth[i], mag: d.mag[i] }); }

// 3. the test
const tot = { nights: 0, anomalies: 0, followed: 0, base: 0, quakes: 0, warned: 0 };
for (const st of o.STATIONS) {
  const f = path.join(dir, `${st.code}.jsonl`); if (!fs.existsSync(f)) continue;
  const byDay = new Map(fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).map(n => [n.day, n]));
  const nights = [...byDay.values()].filter(n => n.zh).map(n => ({ ...n, kp: nightKp(kp, st, n.day, o) }));
  const scored = scoreNights(nights, o), q = nearQuakes(st, quakes, o).filter(x => x.time >= from && x.time < to);
  const t = testStation(scored, q, to + DAY, o);
  for (const k of Object.keys(tot)) tot[k] += t[k];
  const pa = t.followed / t.anomalies, pb = t.base / t.nights;
  console.log(`${st.code}: ${byDay.size} nights fetched, ${nights.length} with data, ${t.nights} scored, ${t.anomalies} anomalous (${(100 * t.anomalies / t.nights).toFixed(1)}%). ` +
    `A quake followed within ${o.AFTER_D} days: anomalous ${(100 * pa).toFixed(1)}%, any night ${(100 * pb).toFixed(1)}% (x${(pa / pb).toFixed(2)}). ` +
    `${t.quakes} M${o.MIN_MAG}+ quakes within ${o.R_KM} km with data before them: ${t.warned} had an anomalous night in the ${o.AFTER_D} days before.`);
}
const pa = tot.followed / tot.anomalies, pb = tot.base / tot.nights;
console.log(`ALL: ${tot.nights} scored nights, ${tot.anomalies} anomalous; followed ${(100 * pa).toFixed(1)}% vs ${(100 * pb).toFixed(1)}% (x${(pa / pb).toFixed(2)}); quakes warned ${tot.warned}/${tot.quakes}`);
