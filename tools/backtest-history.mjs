// Backtest for the historical trend (js/analysis/history.js): which settings best predict where next year's independent
// M5+ quakes happen, and does looking at recent activity beat the plain long-run rate at all?
//   node tools/backtest-history.mjs <catalogue.json>      (from tools/build-history.mjs fetch)
// For each test year Y (1980-2025) every forecast is built from quakes before Y only, then scored on the records of M5+ in
// Y (Poisson log-likelihood per cell and depth band, the CSEP test). The gain is reported per earthquake, in nats, against
// the long-run rate alone, with its spread across years.
import fs from 'node:fs';
import { HIST, NCELL, NBAND, YEAR_MS, yearOf, eraMc, bandOf, cellOf, cellCentre, findRecords, spread, sigmaFor,
  contribution, effectiveYears, effectiveYearsDecayed } from '../js/analysis/history.js';

const file = process.argv[2] || 'history-catalogue.json';
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
// compact rows: [time ms, lat, lon, depth, mag]
const quakes = raw.rows.map(r => ({ time: r[0], lat: r[1], lon: r[2], depth: r[3], mag: r[4] })).sort((a, b) => a.time - b.time);
const out = [];
const log = (s) => { console.log(s); out.push(s); };
log(`${quakes.length} quakes M${raw.minmag}+ from ${new Date(quakes[0].time).toISOString().slice(0, 10)} to ${new Date(quakes.at(-1).time).toISOString().slice(0, 10)}`);

// 1. records
let t0 = Date.now();
const isRec = findRecords(quakes);
const recs = quakes.filter((q, i) => isRec[i]);
log(`records (not aftershocks): ${recs.length} of ${quakes.length} (${(100 * recs.length / quakes.length).toFixed(0)}%), ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const m of [5, 6, 7, 8]) {
  const all = quakes.filter(q => q.mag >= m && yearOf(q.time) >= 1976).length, r = recs.filter(q => q.mag >= m && yearOf(q.time) >= 1976).length;
  log(`  M${m}+ since 1976: ${r} of ${all} are records`);
}

// 2. completeness check: the most common magnitude (+0.2) of all quakes, per era, against ERA_MC
log('completeness by era (most common magnitude + 0.2, all quakes; ERA_MC is what is used):');
const eras = [...HIST.ERA_MC.map(e => e[0]), 2027];
for (let k = 0; k + 1 < eras.length; k++) {
  const h = new Map();
  for (const q of quakes) { const y = yearOf(q.time); if (y >= eras[k] && y < eras[k + 1]) { const b = Math.round(q.mag * 10); h.set(b, (h.get(b) || 0) + 1); } }
  let best = 0, bm = 0; for (const [b, n] of h) if (n > best) { best = n; bm = b; }
  log(`  ${eras[k]}-${eras[k + 1] - 1}: ${[...h.values()].reduce((a, b) => a + b, 0)} quakes, mode M${(bm / 10).toFixed(1)} -> Mc about ${(bm / 10 + 0.2).toFixed(1)}; ERA_MC ${eraMc(eras[k])}`);
}
for (const y0 of [1995, 2000, 2005, 2010, 2015, 2020]) {
  const h = new Map();
  for (const q of quakes) { const y = yearOf(q.time); if (y >= y0 && y < y0 + 5) { const b = Math.round(q.mag * 10); h.set(b, (h.get(b) || 0) + 1); } }
  const row = [40, 42, 44, 45, 46, 48, 50].map(b => `M${(b / 10).toFixed(1)}:${h.get(b) || 0}`).join(' ');
  log(`  ${y0}-${y0 + 4} counts per 0.1 bin: ${row}`);
}

log('records a year at or above M4.5 / M5 / M6 (a jump that is the same everywhere is a change in recording, not a trend):');
{ const c = new Map(); for (const q of recs) { const y = Math.floor(yearOf(q.time)); if (y < 1970) continue; const a = c.get(y) || [0, 0, 0]; if (q.mag >= 4.5) a[0]++; if (q.mag >= 5) a[1]++; if (q.mag >= 6) a[2]++; c.set(y, a); }
  const ys = [...c.keys()].sort(); for (let k = 0; k < ys.length; k += 4) log('  ' + ys.slice(k, k + 4).map(y => `${y}: ${c.get(y).join(' / ')}`).join('   ')); }

// 3. settings to try
const SIGMAS = [25, 50, 100];
const TAUS = [0.5, 1, 2, 5, 10, 20];
const SS = [0, 0.25, 0.5, 0.75];
const AS = [0.1, 0.2, 0.35, 0.5, 0.7];
const FS = [0.005, 0.02, 0.1];
const REGIONAL_KM = 300;
const Y0 = 1980, Y1 = 2025;   // test years (whole years only)
const startOfYear = (y) => (y - 1970) * YEAR_MS;

const band = recs.map(q => bandOf(q.depth));
const w0 = recs.map(q => contribution(q, 0));

const G = NBAND * NCELL;
const longG = new Map([...SIGMAS, REGIONAL_KM].map(s => [s, new Float64Array(G)]));
// the same long-run map from 1964 only (well-located quakes), as a second long-run-only candidate
const MODERN = 1964;
const longM = new Map([...SIGMAS, REGIONAL_KM].map(s => [s, new Float64Array(G)]));
const recentG = new Map();
for (const s of SIGMAS) for (const tau of TAUS) for (const sz of SS) recentG.set(`${s}|${tau}|${sz}`, new Float64Array(G));
const wS = new Map(SS.map(sz => [sz, recs.map(q => contribution(q, sz))]));

// results: per combo, per year, log-likelihood
const res = new Map();
const baseLL = new Map();   // per (sigma|f), per year
const add = (m, k, v) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(v); };

let next = 0;
t0 = Date.now();
for (let y = 1900; y <= Y1; y++) {
  // add the records of year y-1 to the grids (records before y)
  const until = startOfYear(y);
  const from = next;
  while (next < recs.length && recs[next].time < until) next++;
  // decay the recent grids one year, then add last year's records with their own decay
  for (const tau of TAUS) {
    const f = Math.exp(-1 / tau);
    for (const s of SIGMAS) for (const sz of SS) { const g = recentG.get(`${s}|${tau}|${sz}`); for (let k = 0; k < G; k++) g[k] *= f; }
  }
  for (let i = from; i < next; i++) {
    if (!w0[i]) continue;
    const age = (until - recs[i].time) / YEAR_MS, off = band[i] * NCELL;
    const spreads = new Map([...SIGMAS, REGIONAL_KM].map(s => [s, spread(recs[i].lat, recs[i].lon, sigmaFor(recs[i], s))]));
    for (const s of [...SIGMAS, REGIONAL_KM]) {
      const sp = spreads.get(s), L = longG.get(s), LM = longM.get(s), modern = yearOf(recs[i].time) >= MODERN;
      for (let k = 0; k < sp.length; k += 2) { L[off + sp[k]] += sp[k + 1]; if (modern) LM[off + sp[k]] += sp[k + 1]; }
    }
    for (const s of SIGMAS) {
      const sp = spreads.get(s);
      for (const tau of TAUS) {
        const d = Math.exp(-age / tau);
        for (const sz of SS) {
          const g = recentG.get(`${s}|${tau}|${sz}`), w = wS.get(sz)[i] * d;
          for (let k = 0; k < sp.length; k += 2) g[off + sp[k]] += w * sp[k + 1];
        }
      }
    }
  }
  if (y < Y0) continue;

  // targets: records M5+ during year y
  const targets = [];
  for (let i = next; i < recs.length && recs[i].time < startOfYear(y + 1); i++) if (recs[i].mag >= HIST.REF_M) targets.push(band[i] * NCELL + cellOf(recs[i].lat, recs[i].lon));
  const N = targets.length;
  const effL = effectiveYears(1900, y);
  const sumRs = new Map();
  for (const [key, g] of recentG) { let t = 0; for (let k = 0; k < G; k++) t += g[k]; sumRs.set(key, t); }
  for (const s of SIGMAS) {
    const L = longG.get(s), R300 = longG.get(REGIONAL_KM);
    // global floor per band: a thousandth of the band's average cell
    const floor = new Float64Array(NBAND);
    for (let b = 0; b < NBAND; b++) { let t = 0; for (let c = 0; c < NCELL; c++) t += R300[b * NCELL + c]; floor[b] = 1e-3 * t / effL / NCELL; }
    for (const f of FS) {
      const lf = (k) => ((1 - f) * L[k] + f * R300[k]) / effL + floor[Math.floor(k / NCELL)];
      let sumL = 0, sumLocal = 0; for (let k = 0; k < G; k++) { sumL += lf(k); sumLocal += L[k]; }
      sumLocal /= effL;
      const sumRest = sumL - (1 - f) * sumLocal;   // the regional share and the floor, the same in every forecast
      let llBase = -sumL; for (const k of targets) llBase += Math.log(lf(k));
      add(baseLL, `${s}|${f}`, { y, ll: llBase, n: N });
      {
        const LM = longM.get(s), RM = longM.get(REGIONAL_KM), effM = effectiveYears(MODERN, y);
        const lm = (k) => ((1 - f) * LM[k] + f * RM[k]) / effM + floor[Math.floor(k / NCELL)];
        let sum = 0; for (let k = 0; k < G; k++) sum += lm(k);
        let ll = -sum; for (const k of targets) ll += Math.log(lm(k));
        add(baseLL, `${s}|${f}|from ${MODERN}`, { y, ll, n: N });
      }
      for (const tau of TAUS) {
        const effR = effectiveYearsDecayed(1900, y, tau);
        for (const sz of SS) {
          const R = recentG.get(`${s}|${tau}|${sz}`);
          // only where, not how many: the recent map is scaled to the long-run map's world total, so a change in how the
          // whole catalogue is recorded (USGS's magnitudes changed around 2005) can't look like a trend
          const scale = sumLocal / (sumRs.get(`${s}|${tau}|${sz}`) / effR || 1);
          const sumR = sumLocal;
          for (const a of AS) {
            // the recent share replaces part of the local long-run map only; the regional share and the floor stay the same
            let ll = -((1 - f) * ((1 - a) * sumLocal + a * sumR) + sumRest);
            for (const k of targets) ll += Math.log(lf(k) + (1 - f) * a * (scale * R[k] / effR - L[k] / effL));
            add(res, `${s}|${f}|${tau}|${sz}|${a}`, { y, ll, base: llBase, n: N });
          }
        }
      }
    }
  }
}
log(`replay ${Y0}-${Y1}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// 4. summary
const summ = (rows) => {
  const n = rows.reduce((a, r) => a + r.n, 0), gains = rows.map(r => (r.ll - r.base) / r.n);
  const mean = rows.reduce((a, r) => a + r.ll - r.base, 0) / n;
  const m = gains.reduce((a, b) => a + b, 0) / gains.length, sd = Math.sqrt(gains.reduce((a, b) => a + (b - m) ** 2, 0) / (gains.length - 1));
  return { mean, se: sd / Math.sqrt(gains.length), better: gains.filter(g => g > 0).length, years: gains.length };
};
log('\nlong-run rate alone (log-likelihood per earthquake; higher is better):');
for (const [k, rows] of baseLL) log(`  spread ${k.split('|')[0]} km, regional share ${k.split('|')[1]} ${k.split('|')[2] || 'from 1900'}: ${(rows.reduce((a, r) => a + r.ll, 0) / rows.reduce((a, r) => a + r.n, 0)).toFixed(4)}`);
// every setting is compared with the best long-run-only map (its own spread and regional share may be worse)
const baseTotal = (rows) => rows.reduce((a, r) => a + r.ll, 0) / rows.reduce((a, r) => a + r.n, 0);
const bestBaseKey = [...baseLL].sort((a, b) => baseTotal(b[1]) - baseTotal(a[1]))[0][0];
const bestBaseByYear = new Map(baseLL.get(bestBaseKey).map(r => [r.y, r.ll]));
log(`best long-run-only map: spread ${bestBaseKey.split('|')[0]} km, regional share ${bestBaseKey.split('|')[1]} ${bestBaseKey.split('|')[2] || 'from 1900'}`);
for (const rows of res.values()) for (const r of rows) r.base = bestBaseByYear.get(r.y);
const ranked = [...res].map(([k, rows]) => ({ k, ...summ(rows) })).sort((a, b) => b.mean - a.mean);
log('\nbest 25 settings: gain over the best long-run-only map (nats per earthquake), +- standard error, years better:');
log('  spread km | regional | tau years | size S | recent share a');
for (const r of ranked.slice(0, 25)) log(`  ${r.k.split('|').join(' | ')}   gain ${r.mean.toFixed(4)} +- ${r.se.toFixed(4)}, ${r.better}/${r.years} years better`);
const best = ranked[0];
const [bs, bf, , , ba] = best.k.split('|');
log('\nwith the best spread, regional share and recent share, each tau and size S:');
for (const tau of TAUS) log(`  tau ${tau}: ` + SS.map(sz => { const r = ranked.find(x => x.k === `${bs}|${bf}|${tau}|${sz}|${ba}`); return `S ${sz}: ${r.mean.toFixed(4)}`; }).join('   '));
log(`\nbest: spread ${bs} km, regional ${bf}, tau ${best.k.split('|')[2]} y, S ${best.k.split('|')[3]}, a ${ba}: gain ${best.mean.toFixed(4)} +- ${best.se.toFixed(4)} nats per quake (${(100 * (Math.exp(best.mean) - 1)).toFixed(1)}% more probability on where they happened), ${best.better}/${best.years} years better`);
const half = (lo, hi) => summ(res.get(best.k).filter(r => r.y >= lo && r.y <= hi));
for (const [lo, hi] of [[1980, 1999], [2000, 2012], [2013, 2025]]) { const h = half(lo, hi); log(`  ${lo}-${hi}: gain ${h.mean.toFixed(4)} +- ${h.se.toFixed(4)}, ${h.better}/${h.years} years better`); }

if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + out.join('\n') + '\n```\n');
