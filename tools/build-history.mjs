// The historical catalogue for the map's "Historical" view: every USGS (ComCat) earthquake of M4+ since 1900.
//   node tools/build-history.mjs fetch <out.json>            the whole catalogue as compact rows (for the backtest)
//   node tools/build-history.mjs build <out dir> [prev dir]  the files the page reads (published to Cloudflare R2 by
//                                                            .github/workflows/history.yml)
//
// The past never changes (except USGS's occasional corrections), so it is drawn once a year and kept for good:
//   <ver>/tiles/z/x/y.png     pre-drawn tiles up to zoom 4 (tools/history-tiles.mjs), all quakes before "tilesTo"
//   <ver>/regions/x_y.bin.gz  every quake before "tilesTo" in one zoom-5 map tile, for drawing real dots when zoomed in
//   <ver>/all.bin.gz          all of them in one file (for this job's daily runs, and the time-lapse's "M4+" choice)
//   <ver>/replay-m5.bin.gz    the M5+ ones only, for the time-lapse (Research)
// Only the current year changes, so each day writes a small folder of its own:
//   daily/<day>/current.bin.gz   quakes since "tilesTo"
//   daily/<day>/trend.json.gz    where the past 10 years run above normal (computeTrend in history.js), and per-area counts
//   daily/<day>/heat.bin.gz      every quake summed into half-degree cells, for the Heat button (encodeHeat)
//   daily/<day>/unrest.json.gz   every volcano's normal number of nearby quakes in 14 days, for Volcano unrest (Research;
//                                unrestNormals in volcano-unrest.js; the page counts the recent quakes itself)
//   daily/<day>/bvalue.json.gz   the small-to-large ratio (b-value) of the past 20 years, 1-degree places (bvalue.js)
//   daily/<day>/gaps.json.gz     how long since an M7+ last reached each active place, and the test (seismic-gaps.js)
//   daily/<day>/accel.json.gz    how much each place's M5+ quakes of the past 15 years speed up, and the test (acceleration.js)
//   daily/<day>/tides.json.gz    the Moon's and the Earth tide's phase at past quakes, the test (earth-tides.js)
//   daily/<day>/oaf.json.gz      every official USGS aftershock forecast since 2018 as first issued, what followed it,
//                                and the score (aftershock-forecast.js; from USGS; yesterday's file in <prev dir> is reused)
//   daily/<day>/ulf.json.gz      the ULF magnetic signal (Z/H at 0.01 Hz, nightly) of the past 120 nights at the USGS
//                                observatories with quakes nearby, scored (ulf.js; yesterday's file in <prev dir> is reused)
//   daily/<day>/magspikes.json.gz  the Anomaly Detector's magnetometer spikes of the past 30 days and what followed each
//                                (mag-spikes.js; minute data from USGS, Kp from GFZ Potsdam and NOAA)
// and manifest.json (the only file that changes in place) says which version and day are current, which tiles and areas
// exist, and when tilesTo is. Every other file's name changes when its contents do, so browsers keep them for good.
// A full redraw happens when there is no previous build, when tilesTo is before this year's 1 January, or with FULL=1.
// <prev dir> holds the published manifest.json, <ver>/all.bin.gz and the day's oaf.json.gz from the previous run
// (history.yml fetches them).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fetchCatalogSpans } from './usgs-catalog.mjs';
import { encodeQuakes, decodeQuakes, encodeHeat, regionOf, HIST_STYLE } from '../js/analysis/history-codec.js';
import { computeTrend, TREND } from '../js/analysis/history.js';
import { drawZoom } from './history-tiles.mjs';
import { unrestNormals, UNREST } from '../js/analysis/volcano-unrest.js';
import { computeBValues, BVAL } from '../js/analysis/bvalue.js';
import { seismicGaps, GAPS } from '../js/analysis/seismic-gaps.js';
import { accelerationMap, ACCEL } from '../js/analysis/acceleration.js';
import { testTides, TIDES } from '../js/analysis/earth-tides.js';
import { MAG_STATIONS, MAGS, spikeExcess, spikeEvents, followUp, normalChance } from '../js/analysis/mag-spikes.js';
import { OAF } from '../js/analysis/aftershock-forecast.js';
import { buildOaf } from './oaf-fetch.mjs';
import { ULF } from '../js/analysis/ulf.js';
import { buildUlf } from './ulf-fetch.mjs';

const [mode, outArg = 'history-out', prevDir = ''] = process.argv.slice(2);
const MIN_MAG = HIST_STYLE.MIN_MAG;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const readGz = (f) => { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')); } catch { return null; } };
const write = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const gz = (u8) => zlib.gzipSync(u8, { level: 9 });
const stamp = (ms) => new Date(ms).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');   // 20261215-2310
const log = (s) => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${s}\n`); };
// the site's volcano list (tools/build-volcanoes.mjs publishes it); HISTORY_VOLCANOES=<file> stands in for it in tests
const VOLCANOES_URL = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-volcanoes/volcanoes.json';
async function loadVolcanoes() {
  if (process.env.HISTORY_VOLCANOES) return readJson(process.env.HISTORY_VOLCANOES)?.all || null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { const r = await fetch(VOLCANOES_URL, { signal: AbortSignal.timeout(60000) }); if (r.ok) return (await r.json()).all; } catch { /* retry */ }
    await new Promise(res => setTimeout(res, 3000));
  }
  return null;
}
// Magnetic spikes of the past MAGS.DAYS days: the 8 USGS observatories' minute data and Kp, then the detector's rule.
// Optional (returns null when a source is down, and the rest is published without it). HISTORY_NO_MAG=1 skips it.
async function magSpikes(now, quakes) {
  if (process.env.HISTORY_NO_MAG) return null;
  const MIN = 60e3, H = 3600e3, from = Math.floor((now - MAGS.DAYS * 86400e3) / MIN) * MIN - H, to = Math.floor(now / MIN) * MIN;
  const get = async (url) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { signal: AbortSignal.timeout(120000) }); if (r.ok) return await r.json(); } catch { /* retry */ } await new Promise(res => setTimeout(res, 3000)); } return null; };
  const iso = (t) => new Date(t).toISOString().slice(0, 19) + 'Z';
  // Kp: GFZ Potsdam (the official index), and NOAA's for the latest hours GFZ hasn't published yet
  const kp = new Map();
  const gfz = await get(`https://kp.gfz.de/app/json/?start=${iso(from - 3 * H)}&end=${iso(to)}&index=Kp`);
  (gfz?.datetime || []).forEach((t, i) => kp.set(Math.floor(Date.parse(t) / (3 * H)), gfz.Kp[i]));
  const noaa = await get('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json');
  for (const row of Array.isArray(noaa) ? noaa : []) {
    const t = Date.parse(String(Array.isArray(row) ? row[0] : row.time_tag).replace(' ', 'T') + 'Z'), v = parseFloat(Array.isArray(row) ? row[1] : row.Kp);
    const k = Math.floor(t / (3 * H)); if (Number.isFinite(t) && Number.isFinite(v) && !kp.has(k)) kp.set(k, v);
  }
  if (!kp.size) return null;
  const series = await Promise.all(MAG_STATIONS.map(async s => (await get(`https://geomag.usgs.gov/ws/data/?id=${s.code}&type=variation&elements=H&sampling_period=60&starttime=${iso(from)}&endtime=${iso(to - MIN)}&format=json`))?.values?.[0]?.values || null));
  if (series.filter(Boolean).length < 2) return null;
  const events = spikeEvents(spikeExcess(series), from, (t) => kp.get(Math.floor(t / (3 * H)))).filter(e => e.time >= from + H);
  const byCode = new Map(MAG_STATIONS.map(s => [s.code, s]));
  return {
    stations: MAG_STATIONS.map((s, k) => ({ ...s, data: !!series[k], normal: +normalChance(s, quakes, now).toFixed(4) })),
    events: events.map(e => { const f = followUp(e, byCode.get(e.code), quakes, now); return { ...e, pending: f.pending, quakes: f.quakes.map(q => [q.time, +q.mag.toFixed(1), Math.round(q.km)]) }; })
  };
}
// HISTORY_FAKE=<catalogue.json> (from "fetch") stands in for USGS in tests
const fake = process.env.HISTORY_FAKE ? JSON.parse(fs.readFileSync(process.env.HISTORY_FAKE, 'utf8')).rows.map(r => ({ time: r[0], lat: r[1], lon: r[2], depth: r[3], mag: r[4] })) : null;
const fetchSince = async (from, to) => fake ? fake.filter(q => q.time >= from && q.time < to && q.mag >= MIN_MAG)
  : fetchCatalogSpans(from, to, { minmagnitude: String(MIN_MAG) });
const toQuake = (q) => ({ time: q.time, lat: q.lat, lon: q.lon, depth: Number.isFinite(q.depth) ? q.depth : 10, mag: q.mag });
function fromFile(buf) {
  const d = decodeQuakes(zlib.gunzipSync(buf)), out = new Array(d.n);
  for (let i = 0; i < d.n; i++) out[i] = { time: d.time[i], lat: d.lat[i], lon: d.lon[i], depth: d.depth[i], mag: d.mag[i] };
  return out;
}

if (mode === 'fetch') {
  const t0 = Date.now();
  const quakes = await fetchSince(Date.UTC(1900, 0, 1), Date.now());
  const rows = quakes.map(q => [q.time, +q.lat.toFixed(3), +q.lon.toFixed(3), Number.isFinite(q.depth) ? +q.depth.toFixed(1) : 10, +q.mag.toFixed(2)]);
  fs.writeFileSync(outArg, JSON.stringify({ minmag: MIN_MAG, fetched: Date.now(), rows }));
  console.log(`${rows.length} quakes, ${(fs.statSync(outArg).size / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else if (mode === 'build') {
  const now = Date.now(), t0 = now;
  const yearStart = Date.UTC(new Date(now).getUTCFullYear(), 0, 1);
  const prev = prevDir ? readJson(path.join(prevDir, 'manifest.json')) : null;
  const prevAll = prev && fs.existsSync(path.join(prevDir, 'all.bin.gz')) ? path.join(prevDir, 'all.bin.gz') : null;
  const full = process.env.FULL === '1' || !prev || !prevAll || prev.tilesTo < yearStart;
  let manifest;
  let archive;
  if (full) {
    log(`full redraw (${process.env.FULL === '1' ? 'asked for' : !prev ? 'no previous build' : !prevAll ? "previous build's catalogue missing" : 'new year'})`);
    const all = (await fetchSince(Date.UTC(1900, 0, 1), now)).map(toQuake);
    const tilesTo = yearStart, ver = 'v' + stamp(now);
    archive = all.filter(q => q.time < tilesTo);
    log(`${all.length} quakes M${MIN_MAG}+ from USGS, ${archive.length} before ${new Date(tilesTo).toISOString().slice(0, 10)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    const dir = path.join(outArg, ver);
    write(path.join(dir, 'all.bin.gz'), gz(encodeQuakes(archive)));
    // tiles
    const tiles = {};
    let tileBytes = 0;
    for (let z = 0; z <= HIST_STYLE.TILE_ZOOMS; z++) {
      const drawn = drawZoom(archive, z);
      tiles[z] = [...drawn.keys()].sort();
      for (const [key, png] of drawn) { write(path.join(dir, 'tiles', String(z), `${key}.png`), png); tileBytes += png.length; }
      log(`zoom ${z}: ${drawn.size} tiles, ${([...drawn.values()].reduce((a, b) => a + b.length, 0) / 1e6).toFixed(1)} MB`);
    }
    // areas
    const byRegion = new Map();
    for (const q of archive) { const k = regionOf(q.lat, q.lon); let l = byRegion.get(k); if (!l) byRegion.set(k, l = []); l.push(q); }
    const regions = {};
    let regionBytes = 0;
    for (const [k, l] of byRegion) { const b = gz(encodeQuakes(l)); write(path.join(dir, 'regions', `${k}.bin.gz`), b); regions[k] = l.length; regionBytes += b.length; }
    log(`tiles ${(tileBytes / 1e6).toFixed(1)} MB; ${byRegion.size} area files, ${(regionBytes / 1e6).toFixed(1)} MB (largest ${Math.max(...Object.values(regions))} quakes)`);
    manifest = { v: 1, ver, tilesTo, tileZooms: HIST_STYLE.TILE_ZOOMS, regionZoom: HIST_STYLE.REGION_Z, tiles, regions, previousVer: prev?.ver || null };
    archive.current = all.filter(q => q.time >= tilesTo);
  } else {
    archive = fromFile(fs.readFileSync(prevAll));
    log(`daily update of ${prev.ver}: ${archive.length} quakes before ${new Date(prev.tilesTo).toISOString().slice(0, 10)} kept`);
    manifest = { ...prev };
    archive.current = (await fetchSince(prev.tilesTo, now)).map(toQuake);
  }
  // the time-lapse's M5+ file: with every full redraw, and once into an older version that doesn't have it yet
  if (full || !manifest.replay) {
    const b = gz(encodeQuakes(archive.filter(q => q.mag >= 5)));
    write(path.join(outArg, manifest.ver, 'replay-m5.bin.gz'), b);
    manifest.replay = 'replay-m5.bin.gz';
    log(`time-lapse file (M5+): ${(b.length / 1e3).toFixed(0)} KB`);
  }
  const current = archive.current;
  const day = 'd' + stamp(now);
  write(path.join(outArg, 'daily', day, 'current.bin.gz'), gz(encodeQuakes(current)));
  const everything = archive.concat(current).sort((a, b) => a.time - b.time);
  const heat = gz(encodeHeat(everything));
  write(path.join(outArg, 'daily', day, 'heat.bin.gz'), heat);
  log(`heat map: ${(heat.length / 1e3).toFixed(0)} KB`);
  const tt = Date.now(), trend = computeTrend(everything, now);
  write(path.join(outArg, 'daily', day, 'trend.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: TREND, ...trend }))));
  const top = [...trend.cells].sort((a, b) => b[3] / b[4] - a[3] / a[4]).slice(0, 12);
  for (const [lat, lon, band, n, e] of top) console.log(`  above normal: ${lat}, ${lon}, ${['0-70', '70-300', '300+'][band]} km: ${n} against ${e}${e >= 0.1 ? ` (x${(n / e).toFixed(1)})` : ' (almost no history)'}`);
  log(`${current.length} quakes this year; trend: ${trend.cells.length} cells above normal (world scale ${trend.world}), ${trend.summary.length} summary cells, ${((Date.now() - tt) / 1000).toFixed(0)} s`);
  const bv = computeBValues(everything, now);
  write(path.join(outArg, 'daily', day, 'bvalue.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: BVAL, ...bv }))));
  manifest.bvalue = true;
  log(`b-value: ${bv.cells.length} places, world b ${bv.global}, lowest fifth below ${bv.low}, highest above ${bv.high}`);
  const gp = seismicGaps(everything, now);
  write(path.join(outArg, 'daily', day, 'gaps.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: GAPS, ...gp }))));
  manifest.gaps = true;
  log(`seismic gaps: ${gp.cells.length} places, ${gp.cells.filter(c => !c[3]).length} with no M${GAPS.BIG}+ since ${GAPS.FROM}; test ` + gp.test.groups.map(g => `${g.hit}/${g.n}`).join(' '));
  const ta = Date.now(), ac = accelerationMap(everything, now);
  write(path.join(outArg, 'daily', day, 'accel.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: ACCEL, ...ac }))));
  manifest.accel = true;
  log(`accelerating energy: ${ac.places.length} places, ${ac.places.filter(p => p[2] < ACCEL.ACCEL_C).length} accelerating; test ${ac.test.vsBusy.hit} vs ${ac.test.vsBusy.expected} at places as busy, ${((Date.now() - ta) / 1000).toFixed(0)} s`);
  const tt2 = Date.now(), td = testTides(everything, now);
  write(path.join(outArg, 'daily', day, 'tides.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: TIDES, test: td }))));
  manifest.tides = true;
  log(`tides: moon phase p ${td.moon.p} (${td.moon.n} mainshocks), M${TIDES.BIG}+ near full moon ${td.big.nearFull} of ${td.big.n}, local tide p ${td.tide.p}, ${((Date.now() - tt2) / 1000).toFixed(0)} s`);
  // Official aftershock forecasts: optional (USGS down: left out). HISTORY_NO_OAF=1 skips it (tests).
  const to = Date.now(), oaf = process.env.HISTORY_NO_OAF ? null : await buildOaf(now, prevDir ? readGz(path.join(prevDir, 'oaf.json.gz')) : null);
  if (oaf) {
    write(path.join(outArg, 'daily', day, 'oaf.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: OAF, events: oaf.events, score: oaf.score }))));
    manifest.oaf = true;
    const a = oaf.score.all;
    log(`aftershock forecasts: ${oaf.events.length} quakes (${oaf.fetched} new, ${oaf.queried} newly scored); said ${a.said} would happen, ${a.hit} did, of ${a.n}; ${((Date.now() - to) / 1000).toFixed(0)} s`);
  } else { manifest.oaf = false; log('aftershock forecasts left out this time: USGS was down'); }
  // ULF signals: optional (USGS or GFZ down: left out). HISTORY_NO_MAG=1 skips it too.
  const tu2 = Date.now(), ulf = process.env.HISTORY_NO_MAG ? null : await buildUlf(now, prevDir ? readGz(path.join(prevDir, 'ulf.json.gz')) : null, everything);
  if (ulf && ulf.stations.some(s => s.nights.some(n => n[1]))) {
    write(path.join(outArg, 'daily', day, 'ulf.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: ULF, stations: ulf.stations }))));
    manifest.ulf = true;
    log(`ULF signals: ${ulf.fetched} nights fetched (${ulf.failed} not answered); anomalous nights in 120: ${ulf.stations.map(s => `${s.code} ${s.anomalies}`).join(', ')}; ${((Date.now() - tu2) / 1000).toFixed(0)} s`);
  } else { manifest.ulf = false; log('ULF signals left out this time: USGS or GFZ was down'); }
  const ms = await magSpikes(now, everything);
  if (ms) {
    write(path.join(outArg, 'daily', day, 'magspikes.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: MAGS, ...ms }))));
    manifest.magspikes = true;
    const done = ms.events.filter(e => !e.pending);
    log(`magnetic spikes: ${ms.events.length} in ${MAGS.DAYS} days, ${done.filter(e => e.quakes.length).length} of ${done.length} finished ones followed by a quake`);
  } else { manifest.magspikes = false; log('magnetic spikes left out this time: a source was down'); }
  // Volcano unrest: optional, so a missing volcano list doesn't stop the rest
  const volcanoes = await loadVolcanoes();
  if (volcanoes?.length > 1000) {
    const tu = Date.now(), un = unrestNormals(everything, volcanoes, now);
    write(path.join(outArg, 'daily', day, 'unrest.json.gz'), gz(Buffer.from(JSON.stringify({ built: now, settings: UNREST, ...un }))));
    manifest.unrest = true;
    log(`volcano unrest: normals for ${un.list.length} volcanoes (catalogue scale ${un.ratio}), ${((Date.now() - tu) / 1000).toFixed(0)} s`);
  } else { manifest.unrest = false; log('volcano unrest left out this time: no volcano list'); }
  manifest.built = now;
  manifest.day = day;
  manifest.heat = true;
  manifest.counts = { archive: archive.length, current: current.length };
  write(path.join(outArg, 'manifest.json'), JSON.stringify(manifest));
  write(path.join(outArg, 'full.txt'), full ? manifest.ver : '');
  log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else {
  console.error('usage: node tools/build-history.mjs fetch <out.json> | build <out dir> [prev dir]');
  process.exit(1);
}
