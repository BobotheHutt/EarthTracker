// Builds gauges.json (and gauge-ref.json) for the map's Coastal Sea-Level Gauges layer, on GitHub (.github/workflows/gauges.yml).
// Source: the IOC Sea Level Station Monitoring Facility (VLIZ), about 1,000 coastal tide gauges that report every 1-5 minutes.
// Every run reads the newest ~11 hours from each, finds tsunami-like waves with js/analysis/gauge-detect.js and publishes one
// small file, so the page needs no per-gauge requests. Once a day (or when there is none) it also re-learns what is normal for each
// gauge from the previous day, unless a big tsunami-capable quake is in play (so an event never raises its own bar).
//
//   usage: node tools/build-gauges.mjs <output folder> [folder holding the previously published files]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import * as D from '../js/analysis/gauge-detect.js';
import { setBathy, fieldFor, hoursTo } from '../js/analysis/travel-time.js';
import { qualifies } from '../js/analysis/tsunami-context.js';
import { distanceKm } from '../js/worker/regions.js';

const OUT = process.argv[2] || 'out', PREV = process.argv[3] || '';
const IOC = 'https://www.ioc-sealevelmonitoring.org/service.php';
const USGS = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson';
const PRI = ['rad', 'prs', 'flt', 'aqu', 'pwl', 'ras', 'wls', 'ra2'];          // water-level sensors (not battery volts etc.)
const FAST_TYPES = new Set(['SL', 'SW', 'SF', 'SB']);
const REF_MAX_AGE_H = 20;
const UA = { 'user-agent': 'EarthTracker-gauges (+https://earthtracker.net)' };
const now = Date.now(), nowMin = Math.floor(now / 60000);
const r1 = (x) => Math.round(x * 10) / 10, r3 = (x) => Math.round(x * 1000) / 1000;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJson(url, tries = 3, timeout = 60000) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeout) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) { if (i === tries - 1) throw e; await sleep(1500 * (i + 1)); }
  }
}
const readPrev = (name) => { try { return PREV && existsSync(`${PREV}/${name}`) ? JSON.parse(readFileSync(`${PREV}/${name}`, 'utf8')) : null; } catch { return null; } };

setBathy(new Uint8Array(readFileSync(new URL('../data/bathy.bin', import.meta.url))));

// ---- stations ----
const list = await getJson(`${IOC}?query=stationlist&showall=a&format=json`, 3, 120000);
const seen = new Set(), fast = [], slow = [];
for (const r of list) {
  if (!r.Code || seen.has(r.Code)) continue; seen.add(r.Code);
  if (![1, 4].includes(r.status) || !Number.isFinite(r.Lat) || !Number.isFinite(r.Lon) || r.type === 'SD') continue;
  const rate = Number(r.rate);
  if (!(rate > 0) || !PRI.concat('bub').includes(r.sensor)) continue;
  const s = { code: r.Code, name: String(r.Location || r.Code).replace(/_/g, ' '), cc: r.country || '', lat: r3(r.Lat), lon: r3(r.Lon), rate, sensor: r.sensor, last: Date.parse((r.lasttime || '').replace(' ', 'T') + 'Z') };
  (rate <= 5 && FAST_TYPES.has(r.type) && PRI.includes(r.sensor) ? fast : slow).push(s);
}
console.log(`stations: ${fast.length} fast, ${slow.length} slow`);

// ---- quakes that could have sent a tsunami ----
let quakes = [];
try {
  const gj = await getJson(USGS, 3, 30000);
  quakes = gj.features.map(f => ({ id: f.id, mag: f.properties.mag, place: f.properties.place, time: f.properties.time, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], depth: f.geometry.coordinates[2] }))
    .filter(q => qualifies(q, now));
} catch (e) { console.error('USGS feed unavailable, no quake gating this run:', String(e)); }
console.log(`quakes in play: ${quakes.length}`);
const fields = quakes.map(q => fieldFor(q));

// NASA JPL's GUARDIAN publishes, for each big quake it analyses, which GNSS satellite links near the epicentre its "Scout" detector
// flagged as a possible tsunami ripple in the ionosphere (and how confident it is). It's a small file, we read it only for quakes in play,
// and it sends no CORS header, so it has to come through here. The shape below is from GUARDIAN's own page code: data[] of
// { station, satellites[], flagged[], confidence[] }. Anything unexpected becomes "unknown" rather than an error.
async function guardianFor(q) {
  try {
    const res = await fetch(`https://guardian.jpl.nasa.gov/json/events/${encodeURIComponent(q.id)}.json`, { headers: UA, signal: AbortSignal.timeout(20000) });
    if (res.status === 404 || res.status === 403) return { na: 1 };
    if (!res.ok) return null;
    const d = await res.json();
    const rows = Array.isArray(d.data) ? d.data : [];
    let links = 0, flagged = 0, mx = null; const top = [];
    for (const r of rows) {
      const f = Array.isArray(r.flagged) ? r.flagged.length : 0;
      links += Array.isArray(r.satellites) ? r.satellites.length : 0; flagged += f;
      const conf = Array.isArray(r.confidence) ? r.confidence.map(Number).filter(Number.isFinite) : [];
      const m = conf.length ? Math.max(...conf) : null;
      if (m !== null) mx = mx === null ? m : Math.max(mx, m);
      if (f) top.push([String(r.station).slice(0, 12), f, m === null ? null : Math.round(m * 100) / 100]);
    }
    top.sort((a, b) => b[1] - a[1]);
    return { st: rows.length, links, fl: flagged, mx: mx === null ? null : Math.round(mx * 100) / 100, top: top.slice(0, 5) };
  } catch (e) { console.error('GUARDIAN', q.id, String(e)); return null; }
}
const guardian = {};
for (const q of quakes) { const g = await guardianFor(q); if (g) guardian[q.id] = g; }
if (quakes.length) console.log('GUARDIAN:', JSON.stringify(guardian));

// ---- reference stats (what is normal for each gauge) ----
const prevRef = readPrev('gauge-ref.json');
const refAgeH = prevRef ? (now - prevRef.generated) / 3600000 : Infinity;
const refresh = !prevRef || (refAgeH > REF_MAX_AGE_H && quakes.length === 0) || refAgeH > 24 * 7;
const hours = refresh ? 27 : 11;
const t1 = nowMin - (nowMin % D.BIN), t0 = t1 - hours * 60;
const startIso = new Date(t0 * 60000).toISOString().slice(0, 19);
console.log(refresh ? 'refreshing reference stats (27 h window)' : `using reference stats ${refAgeH.toFixed(1)} h old (11 h window)`);

async function fetchPoints(s) {
  try {
    const d = await getJson(`${IOC}?query=data&code=${encodeURIComponent(s.code)}&timestart=${startIso}&format=json`);
    const by = {};
    for (const x of d) if (x.slevel !== null && Math.abs(x.slevel) < 1000) (by[x.sensor] ||= []).push(x);
    const sn = by[s.sensor] ? s.sensor : PRI.find(p => by[p]);
    if (!sn) return [];
    const pts = by[sn].map(x => [Math.floor(Date.parse(x.stime.replace(' ', 'T') + 'Z') / 60000), x.slevel]).sort((a, b) => a[0] - b[0]);
    return pts;
  } catch (e) { return null; }
}

const G = fast.map(s => ({ ...s, res: null, T: 0, nb: [], near: [] }));
let next = 0, failed = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < G.length) {
    const g = G[next++];
    const pts = await fetchPoints(g);
    if (pts === null) { failed++; g.fail = true; continue; }
    g.latest = pts.length ? pts[pts.length - 1][0] : 0;
    if (pts.length < 100) continue;
    g.res = D.residuals(pts, t0, t1);
  }
}));
const withData = G.filter(g => g.res).length;
console.log(`gauges with usable data: ${withData} of ${G.length} (${failed} requests failed)`);
if (withData < 200) { console.error('Too few gauges with usable data, not publishing'); process.exit(1); }

const refOut = {};
for (const g of G) {
  if (!g.res) continue;
  const cut = g.res.length - 90;                              // keep the newest 3 hours out of the reference
  const fresh = D.referenceStats(g.res.subarray(0, cut));
  const old = prevRef?.ref?.[g.code];
  const ref = refresh ? fresh : (old ? { sigma: old[0] / 100, href: old[1] / 100 } : fresh);
  g.ref = ref; g.T = D.thresholdFor(ref);
  refOut[g.code] = [r1(ref.sigma * 100), r1(ref.href * 100)];
}

// neighbours (only among gauges that have data)
for (let i = 0; i < G.length; i++) if (G[i].res) for (let j = i + 1; j < G.length; j++) if (G[j].res) {
  const d = distanceKm(G[i].lat, G[i].lon, G[j].lat, G[j].lon);
  if (d <= D.NEIGHBOUR_KM) { G[i].nb.push(j); G[j].nb.push(i); }
  if (d <= D.NEAR_KM) { G[i].near.push(j); G[j].near.push(i); }
}

// ---- detection over the newest 6 hours of trustworthy residuals ----
const n = Math.floor((t1 - t0) / D.BIN);
const starts = []; for (let k = 0; k < 12; k++) { const s = n - D.WIN - k * D.STEP; if (s >= 0) starts.push(s); }
starts.reverse();
const etaOf = G.map(g => quakes.map((q, qi) => hoursTo(fields[qi], g.lat, g.lon)));
const gate = (i, bin) => quakes.some((q, qi) => etaOf[i][qi] !== null && (t0 + bin * D.BIN) - q.time / 60000 >= 0.9 * etaOf[i][qi] * 60 - 20);
const tsu = quakes.length ? D.scan(G, starts, D.NEED_TSUNAMI, gate) : new Map();
const unusual = D.scan(G, starts, D.NEED_UNUSUAL, null);

const prev = readPrev('gauges.json');
const prevT = new Map((prev?.stations || []).filter(s => s.s === 't').map(s => [s.c, s]));
const stations = [];
G.forEach((g, i) => {
  const o = { c: g.code, n: g.name, cc: g.cc, lat: g.lat, lon: g.lon, r: g.rate };
  if (!g.res || !g.latest || (nowMin - g.latest) > 180) { o.s = 'x'; if (g.latest) o.t = g.latest * 60000; stations.push(o); return; }
  o.t = g.latest * 60000;
  o.sg = r1(g.ref.sigma * 100); o.th = Math.round(g.T * 100);
  const lo = Math.max(0, n - D.WIN);
  const top = D.findWaves(g.res, lo, n, Math.max(0.03, 3 * g.ref.sigma));
  const pk = top.reduce((a, w) => Math.max(a, w.h), 0);
  if (pk <= D.MAX_WAVE) o.pk = Math.round(100 * pk); else o.glitch = 1;   // an impossible swing is a faulty sensor
  if (quakes.length) o.eta = quakes.map((q, qi) => etaOf[i][qi] === null ? null : r1(etaOf[i][qi]));
  const t = tsu.get(i), u = unusual.get(i);
  const ev = t || u;
  if (t) o.s = 't'; else if (u) o.s = 'u'; else if (prevT.has(g.code) && quakes.length && now - (prevT.get(g.code).ev?.t || 0) < 36 * 3600000) { o.s = 't'; o.ev = prevT.get(g.code).ev; o.carried = 1; } else o.s = 'n';
  if (ev && !o.carried) {
    o.ev = { t: (t0 + ev.bin * D.BIN) * 60000, h: Math.round(ev.h * 100), w: ev.n, e: r1(ev.E) };
    const ser = []; for (let b = Math.max(0, n - 180); b < n; b += 3) ser.push(Number.isFinite(g.res[b]) ? Math.round(g.res[b] * 100) : null);
    o.ser = ser;
  }
  stations.push(o);
});
for (const s of slow) stations.push({ c: s.code, n: s.name, cc: s.cc, lat: s.lat, lon: s.lon, r: s.rate, s: s.last && (now - s.last) < 3 * 3600000 ? 'r' : 'x', t: s.last || undefined });

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/gauges.json`, JSON.stringify({ generated: now, guardian, quakes: quakes.map(q => ({ id: q.id, mag: q.mag, place: q.place, time: q.time, lat: r3(q.lat), lon: r3(q.lon) })), stations }));
writeFileSync(`${OUT}/gauge-ref.json`, JSON.stringify({ generated: refresh ? now : prevRef.generated, ref: refOut }));
const count = (s) => stations.filter(x => x.s === s).length;
console.log(`gauges.json: ${count('n')} normal, ${count('u')} unusual, ${count('t')} tsunami, ${count('r')} slow, ${count('x')} no data`);
