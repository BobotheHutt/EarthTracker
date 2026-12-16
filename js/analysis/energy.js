// Energy over time, for the Research view (js/map/energy-layer.js): how much energy the quakes of an area released year
// by year, from the radiated energy of each magnitude (Gutenberg-Richter: log10 E = 1.5 M + 4.8, E in joules). Each step of
// one magnitude is about 32 times the energy, two steps 1,000 times, so the biggest quakes outweigh everything else. In the
// USGS catalogue since 1900: the 1960 Chile M9.5 alone released a fifth of the world's quake energy, the five M9s 40%, all
// the quakes below M7 together 7.5%, and those of M4-4.9 0.3% (so M5+ is enough). A typical year since 1977 adds up to
// about one M8.3; the 1960 quake equals some 55 of them. Facts only.

export const ENERGY = { FROM: 1900, MIN_MAG: 5, TOP: 5 };
export const joules = (m) => 10 ** (1.5 * m + 4.8);
// one quake that would release this much energy
export const magOf = (e) => (Math.log10(e) - 4.8) / 1.5;
// how many quakes of magnitude m equal energy e
export const asMany = (e, m) => e / joules(m);

// d: {n, time, lat, lon, mag} (any order). inside(lat, lon) picks the area. Returns the yearly totals from FROM to the
// year of `now`, the biggest quakes (TOP, biggest first) with their shares, and the shares by size.
export function energyOver(d, inside, now, o = ENERGY) {
  const y0 = o.FROM, y1 = new Date(now).getUTCFullYear(), years = new Float64Array(y1 - y0 + 1), counts = new Uint32Array(y1 - y0 + 1);
  const top = [], bands = [0, 0, 0, 0];   // below M7, M7-7.9, M8-8.9, M9+
  let total = 0, n = 0;
  for (let i = 0; i < d.n; i++) {
    const m = Math.round(d.mag[i] * 10) / 10;
    if (m < o.MIN_MAG || !(d.time[i] < now)) continue;
    const y = new Date(d.time[i]).getUTCFullYear() - y0;
    if (y < 0 || !inside(d.lat[i], d.lon[i])) continue;
    const e = joules(m);
    years[y] += e; counts[y]++; total += e; n++;
    bands[m < 7 ? 0 : m < 8 ? 1 : m < 9 ? 2 : 3] += e;
    if (top.length < o.TOP || m > top[top.length - 1].mag) {
      top.push({ i, mag: m, time: d.time[i], lat: d.lat[i], lon: d.lon[i] });
      top.sort((a, b) => b.mag - a.mag || a.time - b.time);
      if (top.length > o.TOP) top.pop();
    }
  }
  for (const q of top) q.share = total ? joules(q.mag) / total : 0;
  return { from: y0, to: y1, years, counts, total, n, top, bands: bands.map(b => (total ? b / total : 0)) };
}
