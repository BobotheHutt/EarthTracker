// Checks the sequence finder (js/analysis/sequences.js) on made-up quakes.   node tools/test-sequences.mjs
import { findSequences, linkParents } from '../js/analysis/sequences.js';

let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const NOW = Date.UTC(2026, 0, 2);
const H = 3600e3, KM = 1 / 111.19;
let nid = 0; const Q = (mag, lat, lon, hoursAgo, extra = {}) => ({ id: `q${nid++}`, mag, lat, lon, time: NOW - hoursAgo * H, depth: 8, ...extra });
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const only = (seqs) => seqs.map(s => `${s.type}:${s.n}`).join(' ');

// 1. Mainshock and decaying aftershocks (Omori-like) along a 30 km fault: one aftershock sequence
{
  const qs = [Q(5.6, 35, -118, 20)];
  for (let k = 0; k < 60; k++) { const t = 20 * (1 - Math.pow(rnd(), 0.25)); qs.push(Q(1 + 2.6 * rnd() ** 3, 35 + (rnd() - 0.5) * 30 * KM, -118 + (rnd() - 0.5) * 6 * KM, 20 - t - 0.01)); }
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].type === 'aftershocks' && s[0].n >= 55, `aftershocks: expected one aftershock sequence, got ${only(s)}`);
}
// 2. Swarm: 25 quakes M1-2.6 within 3 km over 12 hours, no dominant quake
{
  const qs = []; for (let k = 0; k < 25; k++) qs.push(Q(1 + 1.6 * rnd(), 44.8 + (rnd() - 0.5) * 3 * KM, -111 + (rnd() - 0.5) * 3 * KM, 12 * rnd()));
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].type === 'swarm', `swarm: expected one swarm, got ${only(s)}`);
}
// 3. Two clusters 150 km apart stay separate
{
  const qs = [];
  for (let k = 0; k < 10; k++) qs.push(Q(1.5 + rnd(), 36, -117, 5 * rnd()));
  for (let k = 0; k < 10; k++) qs.push(Q(1.5 + rnd(), 36 + 150 * KM, -117, 5 * rnd()));
  const s = findSequences(qs, NOW);
  ok(s.length === 2, `separate clusters: expected 2 sequences, got ${only(s)}`);
}
// 4. Scattered background over 300 x 300 km: almost nothing linked into sequences
{
  const qs = []; for (let k = 0; k < 200; k++) qs.push(Q(0.5 + 1.5 * rnd(), 36 + (rnd() - 0.5) * 300 * KM, -118 + (rnd() - 0.5) * 300 * KM, 24 * rnd()));
  const s = findSequences(qs, NOW);
  ok(s.length === 0, `background: expected no sequences, got ${only(s)}`);
}
// 5. A long (60 km) M6.8 sequence: one sequence, not several overlapping ones
{
  const qs = [Q(6.8, 40, 140, 10)];
  for (let k = 0; k < 80; k++) qs.push(Q(2.5 + 2 * rnd() ** 2, 40 + (rnd() - 0.5) * 60 * KM, 140 + (rnd() - 0.5) * 10 * KM, 10 * rnd() ** 2));
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].n === 81 && s[0].type === 'aftershocks', `long sequence: expected one of 81, got ${only(s)}`);
}
// 6. Sizes rising: the biggest quake is the newest
{
  const qs = []; for (let k = 0; k < 12; k++) qs.push(Q(1.2 + k * 0.25, 19.4 + (rnd() - 0.5) * 2 * KM, -155.3 + (rnd() - 0.5) * 2 * KM, 6 - k * 0.5));
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].type === 'growing', `growing: expected one growing sequence, got ${only(s)}`);
}
// 6b. Foreshock, then a bigger mainshock: Ridgecrest-like (M6.4, then M7.1 a day and a half later, aftershocks of both)
{
  const qs = [Q(6.4, 35.7, -117.5, 40)];
  for (let k = 0; k < 60; k++) qs.push(Q(2 + 2 * rnd() ** 3, 35.7 + (rnd() - 0.5) * 20 * KM, -117.5 + (rnd() - 0.5) * 20 * KM, 9 + 30 * rnd()));
  qs.push(Q(7.1, 35.77, -117.6, 8.5));
  for (let k = 0; k < 50; k++) qs.push(Q(2 + 2.5 * rnd() ** 3, 35.77 + (rnd() - 0.5) * 50 * KM, -117.6 + (rnd() - 0.5) * 20 * KM, 8.4 * rnd()));
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].type === 'aftershocks' && s[0].main.mag === 7.1 && s[0].foreShare > 0.4, `foreshock: expected aftershocks of the M7.1 with foreshocks, got ${only(s)}`);
}
// 6c. Ordinary ups and downs: the newest quake is the biggest, but only by a little: a swarm, not "growing"
{
  const qs = []; for (let k = 0; k < 12; k++) qs.push(Q(2.0 + 0.3 * rnd() + (k === 11 ? 0.35 : 0), 19.4 + (rnd() - 0.5) * 2 * KM, -155.3 + (rnd() - 0.5) * 2 * KM, 6 - k * 0.5));
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].type === 'swarm', `small rise: expected swarm, got ${only(s)}`);
}
// 7. Order doesn't matter
{
  const qs = []; for (let k = 0; k < 40; k++) qs.push(Q(1 + 2 * rnd(), 38.8 + (rnd() - 0.5) * 20 * KM, -122.8 + (rnd() - 0.5) * 20 * KM, 6 * rnd()));
  const a = JSON.stringify(findSequences(qs, NOW).map(s => s.id + s.n)), b = JSON.stringify(findSequences([...qs].reverse(), NOW).map(s => s.id + s.n));
  ok(a === b, 'order: shuffled input should give the same sequences');
}
// 8. A big quake from 2 days ago, given as context, makes today's quakes its aftershocks
{
  const main = Q(7.0, 36, 141, 50);
  const qs = []; for (let k = 0; k < 20; k++) qs.push(Q(3 + 1.5 * rnd(), 36 + (rnd() - 0.5) * 50 * KM, 141 + (rnd() - 0.5) * 20 * KM, 20 * rnd()));
  const without = findSequences(qs, NOW), withCtx = findSequences(qs, NOW, { context: [main] });
  ok(withCtx.length === 1 && withCtx[0].type === 'aftershocks' && withCtx[0].main.id === main.id && withCtx[0].n === 20,
    `context: expected aftershocks of the M7.0 with 20 live quakes, got ${only(withCtx)}`);
  ok(!without.some(s => s.type === 'aftershocks' && s.main.mag === 7), 'context: without it the M7.0 is unknown');
}
// 9. Active flag and sub-M1 count: a tight burst of 8 tiny quakes in the last 2 hours
//    (tiny quakes hours apart are NOT linked at the default cut-off; the real-data backtest decides whether that is right)
{
  const qs = []; for (let k = 0; k < 8; k++) qs.push(Q(0.3 + 0.2 * rnd(), 44.8 + (rnd() - 0.5) * 0.6 * KM, -111 + (rnd() - 0.5) * 0.6 * KM, 2 * rnd()));
  const s = findSequences(qs, NOW);
  ok(s.length === 1 && s[0].active && s[0].nBelowM1 === 8, `tiny swarm: expected one active sequence of sub-M1 quakes, got ${only(s)} active=${s[0]?.active}`);
}
// 10. Speed: 2,000 quakes worldwide
{
  const qs = []; for (let k = 0; k < 2000; k++) qs.push(Q(0.5 + 3 * rnd() ** 2, (rnd() - 0.5) * 140, (rnd() - 0.5) * 360, 24 * rnd()));
  const t = performance.now(); linkParents(qs); const ms = performance.now() - t;
  console.log(`2,000 quakes linked in ${ms.toFixed(0)} ms`);
  ok(ms < 1500, `speed: 2,000 quakes took ${ms.toFixed(0)} ms`);
}
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'sequence finder: all checks passed');
process.exit(fails.length ? 1 : 0);
