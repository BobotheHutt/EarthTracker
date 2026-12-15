// Checks how quakes from several catalogues are merged (js/feeds/seismic-feeds.js, mergeCatalogues). Run: node tools/test-merge.mjs
import { mergeCatalogues } from '../js/feeds/seismic-feeds.js';
const T = Date.UTC(2026, 11, 15, 4);
const e = (id, mag, lat, lon, dt = 0) => ({ id, mag, lat, lon, time: T + dt * 1000 });
const usgs = [e('us1', 4.6, 38.0, 27.0), e('nc1', 0.4, 38.8, -122.8), e('nc2', 0.5, 38.801, -122.801, 5)];
const ingv = [e('ingv-1', 1.4, 42.73, 13.20), e('ingv-2', 0.3, 40.82, 14.14, 100), e('ingv-3', 0.4, 40.825, 14.145, 103)];
const geonet = [e('geonet-1', 2.1, -38.5, 176.0)];
const emsc = [e('emsc-a', 4.5, 38.05, 27.05, 3), e('emsc-b', 1.5, 42.75, 13.21, 2), e('emsc-c', 2.0, -38.52, 176.02, 4),
  e('emsc-d', 0.6, 38.81, -122.79, 1), e('emsc-e', 1.2, 39.0, 35.0), e('emsc-f', 3.0, 38.02, 27.01, 2)];
const out = mergeCatalogues([usgs, ingv, geonet, emsc]).map(q => q.id).sort();
console.log(out.join(' '));
const want = ['emsc-e', 'emsc-f', 'geonet-1', 'ingv-1', 'ingv-2', 'ingv-3', 'nc1', 'nc2', 'us1'].sort();
const pass = JSON.stringify(out) === JSON.stringify(want);
console.log(pass ? 'merge: all checks passed' : 'FAIL, wanted ' + want.join(' '));
process.exit(pass ? 0 : 1);
