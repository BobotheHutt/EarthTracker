// Backtest of the Magnetic spikes Research view (js/analysis/mag-spikes.js): did the Anomaly Detector's magnetometer
// spikes come before quakes near the station?
//   node tools/backtest-magnetic.mjs <all.bin.gz> [FROM=2010 TO=2025.5]
// Downloads minute data of the 8 USGS observatories a month at a time (USGS geomag web service; INTERMAGNET through the
// British Geological Survey where USGS has gaps, as for 2015-08 to 2016-11), and Kp from GFZ Potsdam; about 20 minutes and
// 2 GB of downloads, nothing kept. all.bin.gz is the historical catalogue (data.earthtracker.net/history/<ver>/all.bin.gz).
// Prints the spikes, how many were followed by a quake, and how many chance alone would give (from each station's own
// record over the same years), then the same for quakes in the 72 hours BEFORE a spike, as a check.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { MAG_STATIONS, MAGS, spikeExcess, spikeEvents, kmBetween } from '../js/analysis/mag-spikes.js';

const MIN = 60e3, H = 3600e3, DAY = 86400e3;
const path = process.argv[2];
if (!path) { console.error('usage: node tools/backtest-magnetic.mjs <all.bin.gz> [FROM=2010 TO=2025.5]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(3).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const FROM = args.FROM ?? 2010, TO = args.TO ?? 2025.5;
const START = Date.UTC(FROM, 0, 1), END = Date.UTC(Math.floor(TO), Math.round((TO % 1) * 12), 1);

async function tryJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(180000) }); if (r.ok) return await r.json(); if (r.status < 500) return null; } catch { /* retry */ }
    await new Promise(res => setTimeout(res, 3000 * (i + 1)));
  }
  return null;
}
async function usgs(id, a, b) {
  for (const type of ['variation', 'adjusted', 'definitive']) {
    const d = await tryJson(`https://geomag.usgs.gov/ws/data/?id=${id}&type=${type}&elements=H&sampling_period=60&starttime=${new Date(a).toISOString()}&endtime=${new Date(b - MIN).toISOString()}&format=json`);
    const v = d?.values?.[0]?.values;
    if (v?.some(x => x !== null)) return v;
  }
  return null;
}
async function gin(id, a, b) {
  const s0 = Math.floor(a / DAY) * DAY, dur = Math.ceil((b - s0) / DAY), n = (b - a) / MIN;
  const d = await tryJson(`https://imag-data.bgs.ac.uk/GIN_V1/GINServices?Request=GetData&format=json&testObsy=0&observatoryIagaCode=${id}` +
    `&dataStartDate=${new Date(s0).toISOString().slice(0, 19)}Z&dataDuration=${dur}&publicationState=best-avail&samplesPerDay=minute&orientation=XYZF`);
  if (!d) return null;
  const out = new Array(n).fill(null), ok = (v) => typeof v === 'number' && Math.abs(v) < 88888;
  (d.datetime || []).forEach((t, k) => { const j = (Date.parse(t) - a) / MIN; if (j >= 0 && j < n && ok(d.X?.[k]) && ok(d.Y?.[k])) out[j] = Math.hypot(d.X[k], d.Y[k]); });
  return out.some(x => x !== null) ? out : null;
}

const kp = await tryJson(`https://kp.gfz.de/app/json/?start=${new Date(START - DAY).toISOString().slice(0, 19)}Z&end=${new Date(END).toISOString().slice(0, 19)}Z&index=Kp`);
if (!kp?.Kp) { console.error('Kp unavailable'); process.exit(1); }
const kpMap = new Map(kp.datetime.map((t, i) => [Math.floor(Date.parse(t) / (3 * H)), kp.Kp[i]]));
const kpAt = (t) => kpMap.get(Math.floor(t / (3 * H)));

// month by month: each month's data starts an hour early, so the first hour's changes can be measured
const events = [], state = {}, hoursWithData = MAG_STATIONS.map(() => new Set());
for (let a = START; a < END;) {
  const d = new Date(a), b = Math.min(END, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  const series = await Promise.all(MAG_STATIONS.map(async s => (await usgs(s.code, a - H, b)) || gin(s.code, a - H, b)));
  const ex = spikeExcess(series);
  ex.forEach((e, k) => { for (let t = MAGS.WINDOW_MIN; t < e.length; t++) if (!Number.isNaN(e[t])) { const time = a - H + t * MIN; if (kpAt(time) < MAGS.KP_MAX) hoursWithData[k].add(Math.floor(time / H)); } });
  events.push(...spikeEvents(ex, a - H, kpAt, MAG_STATIONS, MAGS, state).filter(e => e.time >= a));
  console.error(`${d.toISOString().slice(0, 7)}: ${series.filter(Boolean).length} stations, ${events.length} spikes so far`);
  a = b;
}

// quakes, and each station's chance of one in any 72 hours (over the hours it had data and quiet space weather)
const Q = decodeQuakes(gunzipSync(readFileSync(path)));
const near = MAG_STATIONS.map(s => { const hrs = []; for (let i = 0; i < Q.n; i++) if (Q.mag[i] >= MAGS.MIN_MAG && Q.time[i] >= START - 4 * DAY && Q.time[i] < END + 4 * DAY && kmBetween(s.lat, s.lon, Q.lat[i], Q.lon[i]) <= MAGS.R_KM) hrs.push(Q.time[i]); return hrs.sort((x, y) => x - y); });
const any = (arr, a, b) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; arr[m] <= a ? lo = m + 1 : hi = m; } return lo < arr.length && arr[lo] <= b; };   // a time in (a, b]
const W = MAGS.AFTER_H * H;
const tail = (k, l) => { let t = Math.exp(-l), s = 0; for (let i = 0; i < k + 1000; i++) { if (i >= k) s += t; t *= l / (i + 1); } return s; };
for (const before of [false, true]) {
  let O = 0, E = 0;
  const per = MAG_STATIONS.map((s, k) => {
    const hrs = [...hoursWithData[k]];
    const p0 = hrs.length ? hrs.filter(h => (before ? any(near[k], h * H - W, h * H) : any(near[k], h * H, h * H + W))).length / hrs.length : 0;
    const ev = events.filter(e => e.code === s.code), o = ev.filter(e => (before ? any(near[k], e.time - W, e.time) : any(near[k], e.time, e.time + W))).length;
    O += o; E += ev.length * p0;
    return `${s.code} ${ev.length} spikes, ${o} (chance ${(ev.length * p0).toFixed(1)})`;
  });
  console.log(`${before ? 'Quakes BEFORE spikes (a check)' : 'Spikes followed by a quake'}, M${MAGS.MIN_MAG}+ within ${MAGS.R_KM} km within ${MAGS.AFTER_H} h, ${FROM}-${TO}:`);
  console.log(`  ${events.length} spikes, ${O} vs ${E.toFixed(1)} by chance (x${(O / E).toFixed(2)}); as many or more by luck: ${tail(O, E).toPrecision(2)}`);
  console.log('  ' + per.join('; '));
}
