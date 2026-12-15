// Builds the backgrounds: how many earthquakes are normal for each place, one background per catalogue
// (js/analysis/background.js, tools/source-history.mjs). Run daily by .github/workflows/background.yml.
//   node tools/build-background.mjs <out dir> [previous dir] [only these catalogues, comma separated]
// Writes into <out dir>:
//   backgrounds.json   {v: 2, cell, block, built, sources: {USGS: {...}, EMSC: {...}, JMA: {...}, ...}}: what the page uses
//   background.json    the USGS background alone (version 1), for copies of the page from before Dec 2026
//   archive/<name>.json  our own copies of the catalogues that serve little history (see source-history.mjs)
// <previous dir> holds yesterday's published files: archives are added to, and a catalogue that can't be fetched today keeps
// yesterday's background (for up to a week).
import fs from 'node:fs';
import path from 'node:path';
import { buildBackground, BG } from '../js/analysis/background.js';
import { SOURCES, updateArchive, unpackArchive } from './source-history.mjs';

const [outDir = 'out', prevDir = '', onlyArg = ''] = process.argv.slice(2);
const only = onlyArg ? onlyArg.split(',') : null;
const DAY = 86400e3, end = Math.floor(Date.now() / DAY) * DAY, start = end - 365 * DAY;   // whole days only
const MIN_DAYS = 60;            // an archive is used once it covers this many days
const NOA_BUDGET_MS = 12 * 60e3;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
fs.mkdirSync(path.join(outDir, 'archive'), { recursive: true });
const prev = prevDir ? readJson(path.join(prevDir, 'backgrounds.json')) : null;

const sources = {}, report = [];
for (const [name, [kind, load, minQuakes]] of Object.entries(SOURCES)) {
  if (only && !only.includes(name)) continue;
  const t0 = Date.now();
  let quakes = null, from = start;
  try {
    if (kind === 'full') {
      quakes = await load(start, end);
      if (quakes.length < minQuakes) throw new Error(`only ${quakes.length} quakes, expected at least ${minQuakes}`);
    } else {
      const file = `archive/${name}.json`;
      const arch = await updateArchive(name, prevDir ? readJson(path.join(prevDir, file)) : null, Date.now(), NOA_BUDGET_MS);
      if (arch) fs.writeFileSync(path.join(outDir, file), JSON.stringify(arch));
      const days = arch ? (Math.min(end, arch.to) - Math.max(start, arch.from)) / DAY : 0;
      if (days < MIN_DAYS) { report.push(`${name}: archive covers ${days.toFixed(1)} days (${arch?.events.length || 0} quakes); used from ${MIN_DAYS} days`); continue; }
      from = Math.max(start, arch.from);
      quakes = unpackArchive(arch);
    }
    const b = buildBackground(quakes, from, end, { decluster: false });
    const { v, cell, block, ...entry } = b;
    sources[name] = entry;
    report.push(`${name}: ${b.quakes} quakes over ${b.days.toFixed(0)} days, ${b.nAll.length / 2} cells, ${b.mc.length / 2} blocks with their own Mc, burstiness r ${b.r ?? "none (Poisson)"}, ` +
      `${(JSON.stringify(entry).length / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) {
    const old = prev?.sources?.[name];
    if (old && end - old.end <= 7 * DAY) { sources[name] = old; report.push(`${name}: FAILED (${e.message}); kept yesterday's (to ${new Date(old.end).toISOString().slice(0, 10)})`); }
    else report.push(`${name}: FAILED (${e.message}); left out`);
  }
}

if (!sources.USGS) throw new Error('no USGS background: refusing to publish');
const out = { v: 2, cell: BG.CELL, block: BG.BLOCK, built: Date.now(), sources };
fs.writeFileSync(path.join(outDir, 'backgrounds.json'), JSON.stringify(out));
fs.writeFileSync(path.join(outDir, 'background.json'), JSON.stringify({ v: 1, cell: BG.CELL, block: BG.BLOCK, ...sources.USGS }));
report.push(`backgrounds.json: ${Object.keys(sources).length} catalogues, ${(fs.statSync(path.join(outDir, 'backgrounds.json')).size / 1024).toFixed(0)} KB`);
console.log(report.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Backgrounds\n\n' + report.map(r => `- ${r}`).join('\n') + '\n');
