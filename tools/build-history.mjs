// The historical catalogue: every USGS (ComCat) earthquake of M4+ since 1900, for the "Historical" view.
//   node tools/build-history.mjs fetch <out.json>     the whole catalogue as compact rows (for the backtest)
import fs from 'node:fs';
import { fetchCatalogSpans } from './usgs-catalog.mjs';

const [mode, outFile = 'history-catalogue.json'] = process.argv.slice(2);
const MIN_MAG = 4;
if (mode === 'fetch') {
  const t0 = Date.now();
  let last = 0;
  const quakes = await fetchCatalogSpans(Date.UTC(1900, 0, 1), Date.now(), { minmagnitude: String(MIN_MAG) }, undefined, (n, b) => {
    if (n - last >= 50000) { last = n; console.log(`${n} quakes to ${new Date(b).toISOString().slice(0, 10)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
  });
  const rows = quakes.map(q => [q.time, +q.lat.toFixed(3), +q.lon.toFixed(3), Number.isFinite(q.depth) ? +q.depth.toFixed(1) : 10, +q.mag.toFixed(2)]);
  fs.writeFileSync(outFile, JSON.stringify({ minmag: MIN_MAG, fetched: Date.now(), rows }));
  console.log(`${rows.length} quakes, ${(fs.statSync(outFile).size / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else {
  console.error('usage: node tools/build-history.mjs fetch <out.json>');
  process.exit(1);
}
