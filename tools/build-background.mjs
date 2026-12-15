// Builds background.json: how many earthquakes are normal for each place (js/analysis/background.js), from the past year of
// the USGS catalogue, every magnitude, worldwide. Run daily by .github/workflows/background.yml.
//   node tools/build-background.mjs <out.json> [days, default 365]
import { writeFileSync } from 'node:fs';
import { fetchCatalog } from './usgs-catalog.mjs';
import { buildBackground } from '../js/analysis/background.js';

const out = process.argv[2] || 'background.json';
const days = Number(process.argv[3] || 365);
const end = Math.floor(Date.now() / 86400e3) * 86400e3;           // today 00:00 UTC: whole days only
const start = end - days * 86400e3;

let t = Date.now();
const quakes = await fetchCatalog(start, end, {}, (n) => process.stdout.write(`\r${n} quakes`));
console.log(`\nfetched ${quakes.length} quakes in ${((Date.now() - t) / 1000).toFixed(0)} s`);
if (quakes.length < 10000) throw new Error(`only ${quakes.length} quakes: refusing to publish a background that thin`);

t = Date.now();
const bg = buildBackground(quakes, start, end);
// the page compares against the full count (nAll, see prepareBackground); the count without triggered quakes stays out of the file
const { n: _withoutTriggered, ...published } = bg;
const json = JSON.stringify(published);
writeFileSync(out, json);
console.log(`built in ${((Date.now() - t) / 1000).toFixed(1)} s: ${bg.triggered} triggered, ${bg.nAll.length / 2} cells, ` +
  `${bg.mc.length / 2} blocks with their own Mc, ${(json.length / 1024).toFixed(0)} KB`);
