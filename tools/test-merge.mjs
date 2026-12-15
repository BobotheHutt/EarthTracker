// Checks how quakes from several catalogues are merged (js/feeds/seismic-feeds.js, mergeCatalogues). Run: node tools/test-merge.mjs
import { mergeCatalogues } from '../js/feeds/seismic-feeds.js';
const T = Date.UTC(2026, 11, 15, 4);
const e = (id, mag, lat, lon, dt = 0) => ({ id, mag, lat, lon, time: T + dt * 1000 });
const usgs = [e('us1', 4.6, 38.0, 27.0), e('nc1', 0.4, 38.8, -122.8), e('nc2', 0.5, 38.801, -122.801, 5)];
const ingv = [e('ingv-1', 1.4, 42.73, 13.20), e('ingv-2', 0.3, 40.82, 14.14, 100), e('ingv-3', 0.4, 40.825, 14.145, 103)];
const geonet = [e('geonet-1', 2.1, -38.5, 176.0)];
const emsc = [e('emsc-a', 4.5, 38.05, 27.05, 3), e('emsc-b', 1.5, 42.75, 13.21, 2), e('emsc-c', 2.0, -38.52, 176.02, 4),
  e('emsc-d', 0.6, 38.81, -122.79, 1), e('emsc-e', 1.2, 39.0, 35.0), e('emsc-f', 3.0, 38.02, 27.01, 2)];
const tag = (l, s) => l.map(q => ({ ...q, source: s }));
const merged = mergeCatalogues([tag(usgs, 'USGS'), tag(ingv, 'INGV'), tag(geonet, 'GeoNet'), tag(emsc, 'EMSC')]);
const out = merged.map(q => q.id).sort();
console.log(out.join(' '));
const want = ['emsc-e', 'emsc-f', 'geonet-1', 'ingv-1', 'ingv-2', 'ingv-3', 'nc1', 'nc2', 'us1'].sort();
let pass = JSON.stringify(out) === JSON.stringify(want);
if (!pass) console.log('FAIL, wanted ' + want.join(' '));
// every catalogue that listed a quake is remembered, with its own magnitude
const cats = Object.fromEntries(merged.map(q => [q.id, JSON.stringify(q.cats)]));
const wantCats = { us1: '{"USGS":4.6,"EMSC":4.5}', nc1: '{"USGS":0.4,"EMSC":0.6}', 'ingv-1': '{"INGV":1.4,"EMSC":1.5}', 'geonet-1': '{"GeoNet":2.1,"EMSC":2}',
  'emsc-f': '{"EMSC":3}', 'ingv-2': '{"INGV":0.3}' };
for (const [id, c] of Object.entries(wantCats)) if (cats[id] !== c) { pass = false; console.log(`FAIL cats of ${id}: ${cats[id]}, wanted ${c}`); }
console.log(pass ? 'merge: all checks passed' : 'merge: FAILED');
process.exit(pass ? 0 : 1);
