// Backtest of the official USGS aftershock forecasts (Research view; js/analysis/aftershock-forecast.js).
//   node tools/backtest-aftershock.mjs <cache dir> [FROM=2018]
// Every quake USGS issued a forecast for since FROM: its first forecast, then the quakes that followed inside its circle,
// scored per window (day, week, month, year) and size (M3+ ... M7+) at or above the catalogue's stated completeness.
// Downloads are kept in <cache dir> (one file per quake) so a second run is quick.
import fs from 'node:fs';
import path from 'node:path';
import { OAF, outcome, scoreForecasts } from '../js/analysis/aftershock-forecast.js';
import { listOafEvents, firstForecast, aftershocksOf, pool } from './oaf-fetch.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/backtest-aftershock.mjs <cache dir> [FROM=2018]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const now = Date.now(), from = Date.UTC(args.FROM || 2018, 0, 1);
fs.mkdirSync(dir, { recursive: true });
const events = await listOafEvents(from, now);
console.log(`${events.length} quakes with a USGS aftershock forecast since ${new Date(from).getUTCFullYear()}`);
const items = await pool(events, 4, async (ev) => {
  const fn = path.join(dir, `${ev.id}.json`);
  let c = fs.existsSync(fn) ? JSON.parse(fs.readFileSync(fn, 'utf8')) : null;
  if (!c?.f) c = { ev, f: await firstForecast(ev) };
  if (c.f && (!c.quakes || c.fetched < Math.max(...c.f.windows.map(w => w.to)) + OAF.SETTLE_D * 864e5)) { c.quakes = await aftershocksOf(ev, c.f, now); c.fetched = now; }
  fs.writeFileSync(fn, JSON.stringify(c));
  return c;
});
const ok = items.filter(c => c.f && c.quakes);
const scored = ok.map(c => ({ ...c, counts: outcome(c.f, c.quakes, now) }));
console.log(`${ok.length} with a readable first forecast; ${ok.filter(c => !c.f.region.given).length} without a circle (USGS's usual one used); models: ` +
  Object.entries(ok.reduce((a, c) => ((a[c.f.model] = (a[c.f.model] || 0) + 1), a), {})).map(([k, v]) => `${k} ${v}`).join(', '));
const lag = ok.map(c => (c.f.created - c.ev.time) / 60e3).sort((a, b) => a - b);
console.log(`first forecast issued: median ${lag[lag.length >> 1].toFixed(0)} min after the quake, 90% within ${lag[Math.floor(lag.length * 0.9)].toFixed(0)} min`);
const show = (label, s) => {
  console.log(`\n${label}: ${s.n} questions (window x size). Said ${s.said} would happen, ${s.hit} did. Brier ${s.brier}, skill against the plain average ${s.skill}`);
  for (const g of s.groups) if (g.n) console.log(`  said ${(100 * g.from).toFixed(0)}-${(100 * g.to).toFixed(0)}%: ${g.n}, average said ${(100 * g.said).toFixed(1)}%, happened ${(100 * g.hit / g.n).toFixed(1)}%`);
  console.log(`  M5+ questions: said ${s.big.said}, happened ${s.big.hit} of ${s.big.n}`);
  console.log(`  aftershock counts inside the 95% range: ${s.range.inside} of ${s.range.n} (${(100 * s.range.inside / s.range.n).toFixed(1)}%), above ${s.range.above}, below ${s.range.below}`);
};
show('All', scoreForecasts(scored));
for (const w of OAF.WINDOWS) show(`Window ${w}`, scoreForecasts(scored.map(c => ({ f: { ...c.f, windows: c.f.windows.filter(x => x.label === w) }, counts: c.counts && c.counts.filter((_, i) => c.f.windows[i].label === w) }))));
for (const m of ['RJ', 'generic', 'ETAS']) { const l = scored.filter(c => c.f.model === m); if (l.length) show(`Model ${m} (${l.length})`, scoreForecasts(l)); }
const yrs = [...new Set(scored.map(c => new Date(c.ev.time).getUTCFullYear()))].sort();
for (const y of yrs) { const s = scoreForecasts(scored.filter(c => new Date(c.ev.time).getUTCFullYear() === y)); console.log(`${y}: ${scored.filter(c => new Date(c.ev.time).getUTCFullYear() === y).length} quakes, said ${s.said}, happened ${s.hit} of ${s.n}`); }
