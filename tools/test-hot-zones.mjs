// Synthetic checks for background.js and hot-zones.js. Run: node tools/test-hot-zones.mjs
import { BG, buildBackground, prepareBackground, prepareBackgrounds, decluster, estimateMc, cellOf, cellNeighbours, cellBounds } from '../js/analysis/background.js';
import { findHotZones, log10PoissonTail, log10CountTail } from '../js/analysis/hot-zones.js';
import { SEQ } from '../js/analysis/sequences.js';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) fails++; };
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
// Gutenberg-Richter magnitudes (b = 1) from mMin
const grMag = (mMin) => Math.round((mMin - Math.log10(1 - rnd())) * 10) / 10;
const DAY = 86400e3, END = Date.UTC(2026, 11, 14), START = END - 365 * DAY;
let id = 0;
const quake = (t, lat, lon, mag) => ({ id: `q${id++}`, time: t, lat, lon, mag });

// 0. The declustering link matches the sequences' link
ok(['DF', 'B', 'LOG_ETA0', 'R_MIN_KM', 'T_MIN_S'].every(k => BG[k] === SEQ[k]), 'declustering uses the same link as sequences.js');

// 1. Poisson tail
{
  const exact = (k, l) => { let s = 0, t = Math.exp(-l); for (let i = 0; i < k; i++) { s += t; t *= l / (i + 1); } return Math.log10(1 - s); };
  ok(Math.abs(log10PoissonTail(3, 2) - exact(3, 2)) < 1e-9, `tail(3, 2) = ${log10PoissonTail(3, 2).toFixed(4)}`);
  ok(Math.abs(log10PoissonTail(10, 1) - exact(10, 1)) < 1e-6, `tail(10, 1) = ${log10PoissonTail(10, 1).toFixed(4)} vs ${exact(10, 1).toFixed(4)}`);
  ok(log10PoissonTail(0, 5) === 0 && log10PoissonTail(500, 1) < -800 && Number.isFinite(log10PoissonTail(500, 1)), `tail far out stays finite: ${log10PoissonTail(500, 1).toFixed(0)}`);
  ok(Math.abs(log10PoissonTail(20, 20) - exact(20, 20)) < 1e-9, 'tail in the bulk');
}

// 1b. Negative-binomial tail (bursty catalogues)
{
  // exact by direct sum of the pmf, P(X = x) = C(x + r - 1, x) p^r (1 - p)^x, for whole r
  const nb = (k, mu, r) => { const p = r / (r + mu); let s = 0, t = p ** r; for (let x = 0; x < k; x++) { s += t; t *= (x + r) / (x + 1) * (1 - p); } return Math.log10(1 - s); };
  ok(Math.abs(log10CountTail(10, 3, 5) - nb(10, 3, 5)) < 1e-6, `NB tail(10; 3, r5) = ${log10CountTail(10, 3, 5).toFixed(4)} vs ${nb(10, 3, 5).toFixed(4)}`);
  ok(Math.abs(log10CountTail(5, 8, 2) - nb(5, 8, 2)) < 1e-9, 'NB tail in the bulk');
  ok(Math.abs(log10CountTail(12, 2, 1e5) - log10PoissonTail(12, 2)) < 0.01 && log10CountTail(12, 2) === log10PoissonTail(12, 2), 'huge or no r: Poisson');
  ok(log10CountTail(2000, 1, 3) < -300 && Number.isFinite(log10CountTail(2000, 1, 3)), 'NB tail far out stays finite');
  // a busy place, r 10: twice its normal day is ordinary; a real swarm is still very unlikely
  ok(log10CountTail(52, 24, 10) > -6 && log10PoissonTail(52, 24) < -6, `52 where 24 expected: NB 1e${log10CountTail(52, 24, 10).toFixed(1)}, Poisson 1e${log10PoissonTail(52, 24).toFixed(1)}`);
  ok(log10CountTail(148, 8.5, 10) < -20, `148 where 8.5 expected, r 10: 1e${log10CountTail(148, 8.5, 10).toFixed(1)}`);
  { const d = log10CountTail(7, 0.07, 10) - log10PoissonTail(7, 0.07); ok(d > 0 && d < 1 && log10CountTail(7, 0.07, 10) < -7, `7 where 0.07 expected: still far past the bar (NB 1e${log10CountTail(7, 0.07, 10).toFixed(1)}, Poisson 1e${log10PoissonTail(7, 0.07).toFixed(1)})`); }
}

// 1c. Burstiness measured from history
{
  // a gamma rate per day (shape 8, sum of 8 exponentials), then Poisson quakes: negative binomial with r = 8
  const poisson = (l) => { let n = 0, t = -Math.log(1 - rnd()); while (t < l) { n++; t -= Math.log(1 - rnd()); } return n; };
  const hist = (bursty) => {
    const out = [];
    for (let place = 0; place < 6; place++) for (let d = 0; d < 365; d++) {
      let l = 40; if (bursty) { l = 0; for (let i = 0; i < 8; i++) l -= Math.log(1 - rnd()); l *= 40 / 8; }
      for (let i = poisson(l); i > 0; i--) out.push(quake(START + (d + rnd()) * DAY, 10.1 + 3 * place, 20.1, grMag(1)));
    }
    return out;
  };
  const rb = buildBackground(hist(true), START, END, { decluster: false }).r, rp = buildBackground(hist(false), START, END, { decluster: false }).r;
  ok(rb >= 4 && rb <= 16, `bursty history: r = ${rb} (true 8)`);
  ok(rp === undefined || rp > 50, `Poisson history: r = ${rp} (none, or very large)`);
  const j = buildBackground(hist(true), START, END, { decluster: false });
  ok(prepareBackground(j).r === j.r && prepareBackground({ ...j, r: undefined }).r === Infinity, 'r reaches the prepared background; none means Poisson');
}

// 2. Mc
{
  const mags = []; for (let i = 0; i < 2000; i++) mags.push(grMag(1.3));
  const mc = estimateMc(mags);
  ok(mc >= 1.4 && mc <= 1.6, `Mc of a catalogue complete from 1.3: ${mc}`);
  ok(estimateMc(mags.slice(0, 20)) === null, 'Mc is unknown with 20 quakes');
}

// Background world: The Geysers-like drizzle (38.8N 122.8W, ~20 M1+ per day), a quiet area with a few M2.5+ (35N 118W),
// and an M5.5 with aftershocks last year in the quiet area.
const bgQuakes = [];
for (let i = 0; i < 365 * 20; i++) bgQuakes.push(quake(START + rnd() * 365 * DAY, 38.8 + (rnd() - 0.5) * 0.15, -122.8 + (rnd() - 0.5) * 0.15, grMag(1.0)));
for (let i = 0; i < 300; i++) bgQuakes.push(quake(START + rnd() * 365 * DAY, 33 + rnd() * 4, -120 + rnd() * 4, grMag(1.5)));
const mainT = START + 100 * DAY;
bgQuakes.push(quake(mainT, 35.5, -117.5, 5.5));
for (let i = 0; i < 400; i++) bgQuakes.push(quake(mainT + 60e3 + (Math.exp(rnd() * Math.log(60 * DAY / 60e3)) * 60e3), 35.5 + (rnd() - 0.5) * 0.2, -117.5 + (rnd() - 0.5) * 0.2, grMag(1.5)));

// 3. Declustering
{
  const q = bgQuakes.slice().sort((a, b) => a.time - b.time);
  const dep = decluster(q);
  const after = q.map((e, i) => [e, dep[i]]).filter(([e]) => e.time > mainT && Math.abs(e.lat - 35.5) < 0.15 && Math.abs(e.lon + 117.5) < 0.15 && e.time < mainT + 60 * DAY);
  const removed = after.filter(([, d]) => d).length;
  ok(removed / after.length > 0.9, `aftershocks removed: ${removed} of ${after.length}`);
  const geys = q.map((e, i) => [e, dep[i]]).filter(([e]) => Math.abs(e.lat - 38.8) < 0.1);
  const gRemoved = geys.filter(([, d]) => d).length;
  console.log(`     note: random Geysers drizzle linked as triggered: ${gRemoved} of ${geys.length} (dense places over-link at cut -5)`);
}

const t0 = performance.now();
const json = buildBackground(bgQuakes, START, END);
const bg = prepareBackground(JSON.parse(JSON.stringify(json)));
console.log(`     background: ${json.quakes} quakes, ${json.triggered} triggered, ${json.n.length / 2} cells, ${json.mc.length / 2} Mc blocks, ${JSON.stringify(json).length} bytes, ${(performance.now() - t0).toFixed(0)} ms`);

// 4. Mc per block
ok(bg.mcAt(38.8, -122.8) <= 1.4, `Geysers Mc ${bg.mcAt(38.8, -122.8)}`);
ok(bg.mcAt(0, 0) === BG.MC_DEFAULT, `empty ocean Mc ${bg.mcAt(0, 0)}`);
ok(prepareBackground({ ...json, v: 2 }) === null, 'unknown file version is refused');
const bgAll = bg, bgN = prepareBackground(json, 'n'), gc = cellOf(38.8, -122.8);
ok(bgAll.perDay(gc) > bgN.perDay(gc), `with triggered quakes counted (default), Geysers centre cell rate ${bgAll.perDay(gc).toFixed(2)} vs ${bgN.perDay(gc).toFixed(2)} per day without`);

const NOW = END + 12 * 3600e3;
const live = (n, lat, lon, mMin, spanMs, spread = 0.05) => Array.from({ length: n }, () => quake(NOW - rnd() * spanMs, lat + (rnd() - 0.5) * spread, lon + (rnd() - 0.5) * spread, grMag(mMin)));

// 5. An ordinary day at The Geysers is not hot
{
  let hot = 0;
  for (let d = 0; d < 50; d++) { const z = findHotZones(live(20, 38.8, -122.8, 1.0, DAY, 0.15), NOW, bg); if (z.length) hot++; }
  ok(hot <= 1, `ordinary Geysers days flagged: ${hot} of 50`);
}

// 6. A burst at The Geysers is hot (60 in 3 hours)
{
  const z = findHotZones([...live(20, 38.8, -122.8, 1.0, DAY, 0.15), ...live(60, 38.8, -122.8, 1.0, 3 * 3600e3)], NOW, bg);
  ok(z.length === 1 && z[0].window === '3h', `Geysers burst: ${z.map(x => `${x.window} k=${x.k} exp=${x.expected.toFixed(1)} p=1e${x.log10p.toFixed(1)}`).join('; ')}`);
}

// 7. Five M2.5+ in a quiet area is hot; a single quake is not; quakes below Mc are ignored
{
  const z = findHotZones(live(5, 34, -119, 2.5, 6 * 3600e3), NOW, bg);
  ok(z.length === 1, `5 quakes in a quiet area: ${z.map(x => `k=${x.k} exp=${x.expected.toFixed(3)} mc=${x.mc}`).join('; ')}`);
  ok(findHotZones(live(1, 34, -119, 3, 3600e3), NOW, bg).length === 0, 'one quake is never a hot zone');
  ok(findHotZones(live(30, 0.5, 0.5, 2.0, 3600e3).map(e => ({ ...e, mag: Math.min(e.mag, 4.0) })), NOW, bg).length === 0, 'quakes below Mc 4.5 in the open ocean are ignored');
  ok(findHotZones(live(6, 0.5, 0.5, 4.6, 3600e3), NOW, bg).length === 1, 'six M4.6+ in an hour in the open ocean is hot');
}

// 8. Neighbouring cells merge into one zone; across the date line too
{
  const z = findHotZones(live(40, 34, -119, 2.5, 3 * 3600e3, 0.8), NOW, bg);
  ok(z.length === 1 && z[0].cells.length > 4, `spread burst merges into one zone of ${z[0]?.cells.length} cells`);
  const dl = findHotZones([...live(5, -17, 179.95, 4.6, 3600e3, 0.05).map(e => ({ ...e, lon: 179.95 })), ...live(5, -17, -179.95, 4.6, 3600e3, 0.05).map(e => ({ ...e, lon: -179.95 }))], NOW, bg);
  ok(dl.length === 1 && Math.abs(Math.abs(dl[0].lon) - 180) < 0.2, `date line burst is one zone at lon ${dl[0]?.lon.toFixed(2)}`);
}

// 9. Neighbours: wraps columns, stops at the poles
ok(cellNeighbours(cellOf(0, -179.99)).includes(cellOf(0, 179.99)), 'neighbours wrap round the date line');
ok(cellNeighbours(cellOf(89.99, 0)).length === 6, 'neighbours stop at the pole');

{ const b = cellBounds(cellOf(38.85, -122.75)); ok(Math.abs(b[0][0] - 38.8) < 1e-9 && Math.abs(b[0][1] + 122.8) < 1e-9 && Math.abs(b[1][0] - 39) < 1e-9 && Math.abs(b[1][1] + 122.6) < 1e-9, `cell bounds ${JSON.stringify(b)}`); }
{
  const z = findHotZones(live(6, 0.5, 0.5, 4.6, 3600e3, 0.01), NOW, bg)[0];
  // one hot centre cell -> its 3 x 3 area -> a square outline of 12 cell edges
  ok(z && z.area.length === 9 && z.edges.length === 12, `hot area ${z?.area.length} cells, outline ${z?.edges.length} edges`);
}

// 10. Old quakes and future quakes are outside the windows
ok(findHotZones(live(40, 34, -119, 2.5, 3600e3).map(e => ({ ...e, time: e.time - 2 * DAY })), NOW, bg).length === 0, 'quakes 2 days old are ignored');

// 12. One background per catalogue: each catalogue is counted against its own normal
{
  const hist = (n, la0, la1, lo0, lo1, mMin) => Array.from({ length: n }, () => quake(START + rnd() * 365 * DAY, la0 + rnd() * (la1 - la0), lo0 + rnd() * (lo1 - lo0), grMag(mMin)));
  // USGS: northern Baja with small quakes (Mc about 1.6) and Japan with only its M4.4+ quakes; EMSC: a sprinkling of M3+;
  // JMA: Japan complete to about M0.9 (about 55 a day over the region)
  const usgsH = [...hist(400, 31, 32.6, -116.6, -115, 1.5), ...hist(150, 34, 38, 138, 142, 4.4)];
  const jmaH = hist(20000, 34, 38, 138, 142, 0.8);
  const emscH = [...hist(200, 34, 38, 138, 142, 3), ...hist(100, 31, 32.6, -116.6, -115, 2.5)];
  const multi = prepareBackgrounds({ v: 2, cell: BG.CELL, block: BG.BLOCK, sources: {
    USGS: buildBackground(usgsH, START, END), JMA: buildBackground(jmaH, START, END), EMSC: buildBackground(emscH, START, END) } });
  ok(multi && multi.sources.size === 3 && multi.sources.get('JMA').mcAt(36, 140) < 1.2 && multi.sources.get('USGS').mcAt(36, 140) >= 4.3,
    `three catalogues, JMA Mc ${multi?.sources.get('JMA').mcAt(36, 140)} and USGS Mc ${multi?.sources.get('USGS').mcAt(36, 140)} in Japan`);
  ok(prepareBackgrounds(buildBackground(usgsH, START, END))?.sources.has('USGS'), 'a version-1 file is read as USGS');

  // Northern Baja: 7 small quakes only Mexico's network listed (no background for it). Against the mixed count they look
  // like a hot zone; counted catalogue by catalogue, they don't.
  const baja = live(7, 31.5, -115.6, 1.7, 20 * 3600e3, 0.1).map(e => ({ ...e, source: 'SSN', cats: { SSN: e.mag } }));
  const oneBg = prepareBackground(buildBackground(usgsH, START, END));
  ok(findHotZones(baja, NOW, oneBg).length === 1, 'Baja: mixing catalogues against the USGS normal makes a false hot zone');
  ok(findHotZones(baja, NOW, multi).length === 0, 'Baja: counted per catalogue, no hot zone');

  // Japan: a swarm of 20 small quakes only JMA listed. USGS alone can't see it; JMA's own count can. The magnitudes used are
  // JMA's (in cats), not the record's own (set below JMA's completeness here, so using it would hide the swarm).
  const swarm = live(20, 36.0, 140.0, 1.5, 20 * 3600e3, 0.08).map(e => ({ ...e, mag: 0.3, source: 'USGS', cats: { JMA: e.mag } }));
  const zj = findHotZones(swarm, NOW, multi);
  ok(zj.length === 1 && zj[0].source === 'JMA' && zj[0].k === 20 && zj[0].mc < 1.2, `Japan swarm found by JMA's count: ${zj.map(z => `${z.source} k=${z.k} Mc${z.mc}`)}`);
  ok(findHotZones(swarm.map(e => ({ ...e, cats: { USGS: 1.5 } })), NOW, multi).length === 0, 'the same swarm counted as USGS-only quakes: below USGS completeness, nothing');
  // a record without cats counts for its own source
  ok(findHotZones(swarm.map(({ cats, ...e }) => ({ ...e, mag: cats.JMA, source: 'JMA' })), NOW, multi)[0]?.source === 'JMA', 'quakes without cats count for their own source');

  // An ordinary day in Japan for JMA: about 55 quakes spread over the region at the normal rate
  const ordinary = live(55, 36, 140, 0.8, DAY, 4).map(e => ({ ...e, source: 'JMA', cats: { JMA: e.mag } }));
  ok(findHotZones(ordinary, NOW, multi).length === 0, 'an ordinary JMA day: no hot zone');

  // Several catalogues tested in one place: the bar is raised (Bonferroni). A burst both USGS and EMSC listed in a quiet place.
  const burst = live(6, 0.5, 0.5, 4.6, 3600e3, 0.05).map(e => ({ ...e, source: 'USGS', cats: { USGS: e.mag, EMSC: e.mag } }));
  const zb = findHotZones(burst, NOW, multi)[0];
  const raw = zb && log10PoissonTail(zb.k, zb.expected);
  ok(zb && zb.tested === 2 && Math.abs(zb.log10p - (raw + Math.log10(2))) < 1e-9, `two catalogues tested: p raised by 2 (1e${raw?.toFixed(2)} -> 1e${zb?.log10p.toFixed(2)})`);
}

// 11. Speed: 10 000 live quakes worldwide
{
  const many = Array.from({ length: 10000 }, () => quake(NOW - rnd() * DAY, -60 + rnd() * 120, -180 + rnd() * 360, grMag(1)));
  const t = performance.now(); findHotZones(many, NOW, bg); const ms = performance.now() - t;
  ok(ms < 200, `10 000 quakes in ${ms.toFixed(0)} ms`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
