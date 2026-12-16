// Backtest of the Volcano unrest view (js/analysis/volcano-unrest.js): do more M4+ quakes than a volcano's own normal
// come before its eruptions?
//   node tools/backtest-volcano-unrest.mjs <all.bin.gz> [volcanoes.json] [eruptions.json]
// all.bin.gz is the historical catalogue (data.earthtracker.net/history/<ver>/all.bin.gz). The volcanoes default to the
// site's own list (the data-volcanoes branch) and the eruptions to the Smithsonian's eruptions since 1960 (its web service).
// Every DAY from 1980 to mid-2025, for every Holocene volcano that isn't erupting: the counting quakes within R_KM in the
// past DAYS against its normal, and whether an eruption starts there in the next DAYS. Prints, for "any quake" and for
// each score, how often an eruption followed, against the normal chance, and how many eruptions it caught. Options as
// KEY=value: R, W (window days), H (horizon days), D (max depth), M (min magnitude), STEP (days), FROM, TO (years),
// DORM=1 (only volcanoes with no eruption in the past 10 years), LIST=<threshold index> (name the eruptions caught).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeQuakes } from '../js/analysis/history-codec.js';
import { UNREST, kmBetween, unrestScore } from '../js/analysis/volcano-unrest.js';

const DAY = 86400e3, YEAR = 365.25 * DAY;
const [catPath, volPath, eruPath] = process.argv.slice(2).filter(a => !a.includes('='));
if (!catPath) { console.error('usage: node tools/backtest-volcano-unrest.mjs <all.bin.gz> [volcanoes.json] [eruptions.json] [KEY=value ...]'); process.exit(1); }
const args = Object.fromEntries(process.argv.slice(2).filter(a => a.includes('=')).map(a => a.split('=')).map(([k, v]) => [k, +v]));
const R = args.R ?? UNREST.R_KM, W = (args.W ?? UNREST.DAYS) * DAY, H = (args.H ?? UNREST.DAYS) * DAY, MAXD = args.D ?? UNREST.MAX_DEPTH;
const MMIN = args.M ?? UNREST.MIN_MAG, STEP = (args.STEP ?? 1) * DAY, FROM = args.FROM ?? 1980, TO = args.TO ?? 2025;
const REG = UNREST.REGIONAL_KM, SHARE = UNREST.REGIONAL_SHARE, HIST0 = UNREST.FROM;

const getJson = async (p, url) => (p ? JSON.parse(readFileSync(p, 'utf8')) : (await fetch(url, { signal: AbortSignal.timeout(120000) })).json());
const Q = decodeQuakes(gunzipSync(readFileSync(catPath)));
const vols = (await getJson(volPath, 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-volcanoes/volcanoes.json')).all;
const eru = (await getJson(eruPath, 'https://webservices.volcano.si.edu/geoserver/GVP-VOTW/wfs?service=WFS&version=1.0.0&request=GetFeature' +
  '&typeName=GVP-VOTW:E3WebApp_Eruptions1960&outputFormat=application/json')).features.map(f => f.properties);
const ms = (s) => Date.UTC(+s.slice(0, 4), Math.max(0, +s.slice(4, 6) - 1), Math.max(1, +s.slice(6, 8)));
const ER = new Map();
for (const p of eru) {
  if (!p.StartDate || String(p.StartDate).length !== 8) continue;
  const s = ms(String(p.StartDate));
  const e = p.EndDate && String(p.EndDate).length === 8 && p.EndDateYear ? ms(String(p.EndDate)) : (p.ContinuingEruption === 'True' ? Infinity : s + DAY);
  if (!ER.has(p.VolcanoNumber)) ER.set(p.VolcanoNumber, []);
  ER.get(p.VolcanoNumber).push({ s, e: Math.max(e, s) });
}

// the counting quakes near each volcano (times only, sorted)
const grid = new Map();
for (let i = 0; i < Q.n; i++) {
  if (Q.depth[i] > MAXD || Q.mag[i] < MMIN || Q.time[i] < HIST0) continue;
  const k = Math.floor(Q.lat[i]) * 1000 + ((Math.floor(Q.lon[i]) % 360) + 360) % 360;
  let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i);
}
const near = (lat, lon, r) => {
  const out = [], dl = Math.ceil(r / 111) + 1, dk = Math.ceil(r / (111 * Math.max(0.1, Math.cos(lat * Math.PI / 180)))) + 1;
  for (let a = Math.floor(lat) - dl; a <= Math.floor(lat) + dl; a++) for (let b = -dk; b <= dk; b++) {
    const l = grid.get(a * 1000 + (((Math.floor(lon) + b) % 360) + 360) % 360);
    if (l) for (const i of l) if (kmBetween(lat, lon, Q.lat[i], Q.lon[i]) <= r) out.push(i);
  }
  return out;
};
const zones = vols.map(v => ({ v, loc: near(v.lat, v.lon, R).map(i => Q.time[i]).sort((a, b) => a - b), reg: near(v.lat, v.lon, REG) }));
const regAll = [...new Set(zones.flatMap(z => z.reg))].map(i => Q.time[i]).sort((a, b) => a - b);
zones.forEach(z => { z.reg = z.reg.map(i => Q.time[i]).sort((a, b) => a - b); });
const lower = (arr, x) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; arr[m] < x ? lo = m + 1 : hi = m; } return lo; };
const countIn = (arr, a, b) => lower(arr, b) - lower(arr, a);

const thresholds = [0, 1, 2, 3, 4];   // score from; 0 = any counting quake
const T = thresholds.map(() => ({ flag: 0, hit: 0, caught: new Set() }));
const base = { n: 0, e: 0, onsets: new Set() };
const END = Date.UTC(TO, 6, 1) - H, START = Date.UTC(FROM, 0, 1);
const ratio = new Map();
for (let t = START; t < END; t += STEP) { const past = countIn(regAll, HIST0, t - W) / (t - W - HIST0); ratio.set(t, past ? (countIn(regAll, t - W, t) / W) / past : 1); }
for (const z of zones) {
  const er = ER.get(z.v.id) || [];
  for (let t = START; t < END; t += STEP) {
    if (er.some(e => e.s <= t && e.e >= t - 30 * DAY)) continue;   // erupting now or just ended
    if (args.DORM && er.some(e => e.s < t && e.s > t - UNREST.QUIET_YEARS * YEAR)) continue;
    const next = er.find(e => e.s >= t && e.s < t + H);
    const n = countIn(z.loc, t - W, t), span = t - W - HIST0;
    const e = ((1 - SHARE) * countIn(z.loc, HIST0, t - W) / span + SHARE * countIn(z.reg, HIST0, t - W) / span * (R / REG) ** 2 + UNREST.FLOOR_PER_DAY / DAY) * W * ratio.get(t);
    base.n++; if (next) { base.e++; base.onsets.add(z.v.id + ':' + next.s); }
    if (!n) continue;
    const score = unrestScore(n, e);
    thresholds.forEach((s, k) => { if (score >= s) { T[k].flag++; if (next) { T[k].hit++; T[k].caught.add(z.v.id + ':' + next.s); } } });
  }
}
const p0 = base.e / base.n, ne = base.onsets.size;
console.log(`within ${R} km, past ${W / DAY} days, eruption in the next ${H / DAY} days, depth <= ${MAXD} km, M${MMIN}+, ${FROM}-${TO}` +
  `${args.DORM ? `, volcanoes quiet ${UNREST.QUIET_YEARS} years` : ''}: normally ${(p0 * 1000).toFixed(2)} in 1,000 (${base.n.toLocaleString()} volcano-days, ${ne} eruptions)`);
thresholds.forEach((s, k) => {
  const p = T[k].hit / T[k].flag;
  console.log(`  ${s ? 'score ' + s + '+' : 'any quake'}: ${T[k].flag.toLocaleString()} volcano-days, eruption followed ${(p * 1000).toFixed(2)} in 1,000` +
    ` (${(p / p0).toFixed(1)}x normal), caught ${T[k].caught.size} of ${ne} eruptions (${(T[k].caught.size / ne * 100).toFixed(0)}%)`);
});
if (Number.isFinite(args.LIST)) {
  const names = new Map(vols.map(v => [v.id, v.name]));
  console.log([...T[args.LIST].caught].map(k => { const [id, t] = k.split(':'); return [new Date(+t).toISOString().slice(0, 10), names.get(+id)]; })
    .sort().map(([d, n]) => `${n} ${d}`).join('; '));
}
