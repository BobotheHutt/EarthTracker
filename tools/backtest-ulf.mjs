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
import { mainshocks } from '../js/analysis/earth-tides.js';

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

// 3. the test: all M5+ quakes, then mainshocks only (aftershocks left out, Gardner-Knopoff), since quakes come in
// sequences and anomalous nights during a busy sequence would look like warnings of the next aftershock
quakes.sort((a, b) => a.time - b.time);
const main = mainshocks(quakes.filter(q => q.time >= from - 3 * 365 * DAY && q.mag >= o.MIN_MAG - 0.5));
const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '-');
for (const [label, list] of [['all M' + o.MIN_MAG + '+ quakes', quakes], ['mainshocks only', main]]) {
  const tot = { nights: 0, anomalies: 0, followed: 0, base: 0, preceded: 0, baseBefore: 0, quakes: 0, warned: 0, cov: 0 };
  console.log(`\n${label}:`);
  for (const st of o.STATIONS) {
    const f = path.join(dir, `${st.code}.jsonl`); if (!fs.existsSync(f)) continue;
    const byDay = new Map(fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).map(n => [n.day, n]));
    const nights = [...byDay.values()].filter(n => n.zh).map(n => ({ ...n, kp: nightKp(kp, st, n.day, o) }));
    const scored = scoreNights(nights, o), q = nearQuakes(st, list, o).filter(x => x.time >= from && x.time < to);
    const t = testStation(scored, q, to + DAY, o, 2000);
    for (const k of Object.keys(tot)) tot[k] += k === 'cov' ? t.covered * t.quakes : t[k];
    console.log(`  ${st.code}: ${byDay.size} nights, ${nights.length} with data, ${t.nights} scored, ${t.anomalies} anomalous (${pct(t.anomalies, t.nights)}). ` +
      `Quake within ${o.R_KM} km in the next ${o.AFTER_D} days: after anomalous nights ${pct(t.followed, t.anomalies)}, after any ${pct(t.base, t.nights)} (x${((t.followed / t.anomalies) / (t.base / t.nights)).toFixed(2)}, shift test p ${t.p}). ` +
      `In the ${o.AFTER_D} days before: ${pct(t.preceded, t.anomalies)} vs ${pct(t.baseBefore, t.nights)}. ${t.quakes} quakes with data before them: ${t.warned} had an anomalous night in the ${o.AFTER_D} days before, chance ${pct(t.covered * t.quakes, t.quakes)}.`);
  }
  console.log(`  ALL: ${tot.nights} scored nights, ${tot.anomalies} anomalous; followed ${pct(tot.followed, tot.anomalies)} vs ${pct(tot.base, tot.nights)} (x${((tot.followed / tot.anomalies) / (tot.base / tot.nights)).toFixed(2)}); ` +
    `preceded ${pct(tot.preceded, tot.anomalies)} vs ${pct(tot.baseBefore, tot.nights)}; quakes warned ${tot.warned}/${tot.quakes}, chance about ${tot.cov.toFixed(1)}`);
}
