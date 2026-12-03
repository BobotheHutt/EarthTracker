// Quick check of the gauge detector on made-up data: a tide plus wind ripples, with a tsunami-like wave train added to some gauges.
//   node tools/test-gauges.mjs
import * as D from '../js/analysis/gauge-detect.js';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const t0 = 28000000, t1 = t0 + 12 * 60;                     // 12 hours, minutes since 1970
const series = (wave) => { const p = []; for (let t = t0; t < t1; t++) {
  const tide = 1.2 * Math.sin((t - t0) / 60 * 2 * Math.PI / 12.42), ripple = 0.01 * (rnd() - 0.5);
  const tsu = wave && t > t0 + 560 && t < t0 + 715 ? wave * Math.sin((t - t0 - 560) / 25 * 2 * Math.PI) : 0;
  p.push([t, tide + ripple + tsu]); } return p; };
const mk = (wave, near) => { const res = D.residuals(series(wave), t0, t1); const ref = D.referenceStats(res.subarray(0, res.length - 90)); return { res, T: D.thresholdFor(ref), nb: [], near: [] }; };
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
// 1. quiet gauge: nothing
let g = [mk(0)]; ok(D.scan(g, [240, 255, 270], 4, null).size === 0, 'quiet gauge should not be flagged');
// 2. one gauge on its own can earn at most 3 points, so at the 4 points we require it is never flagged by itself
g = [mk(0.4)]; ok(D.scan(g, [240, 255, 270], 4, null).size === 0, 'a lone gauge cannot confirm on its own');
// 2b. two neighbours with a strong wave train agree and are flagged
g = [mk(0.4), mk(0.4)]; g[0].nb = [1]; g[1].nb = [0]; ok(D.scan(g, [240, 255, 270], 4, null).size === 2, 'two neighbours with strong waves should be flagged');
// 3. one gauge, small wave train just over the floor: a solo gauge is not enough
g = [mk(0.09)]; ok(D.scan(g, [240, 255, 270], 4, null).size === 0, 'a small solo wave should not be flagged');
// 4. three neighbours, moderate waves in step: flagged together
g = [mk(0.12), mk(0.12), mk(0.12)]; g.forEach((x, i) => { x.nb = [0, 1, 2].filter(j => j !== i); });
ok(D.scan(g, [240, 255, 270], 4, null).size >= 2, 'three neighbours in step should be flagged');
// 5. the arrival check vetoes a wave that came too early
g = [mk(0.4), mk(0.4)]; g[0].nb = [1]; g[1].nb = [0]; ok(D.scan(g, [240, 255, 270], 4, () => false).size === 0, 'the gate should be able to veto');
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'gauge detector: all checks passed');
process.exit(fails.length ? 1 : 0);
