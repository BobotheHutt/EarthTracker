// Magnetic spikes (Research view): the Anomaly Detector's magnetometer rule, run over past data to see whether its spikes
// came before quakes near the station. Shared by the daily GitHub job (tools/build-history.mjs: the past 30 days), the
// page (js/map/mag-spikes-layer.js) and the backtest (tools/backtest-magnetic.mjs: 2010 to mid-2025). Plain functions.
//
// The rule (js/worker/detection-worker.js): at each of the 8 USGS observatories, the change in the horizontal field (H)
// over the last 60 minutes; a station spikes when its change, as a size, is at least 12 nT more than the middle (median)
// station's, and Kp is below 5 (a geomagnetic storm moves every station). Spikes less than 24 hours apart at one station
// are one spike. "Followed": an M4.5+ quake within 200 km in the next 72 hours.
//
// Backtest, 2010 to mid-2025 (USGS minute data, INTERMAGNET where USGS has gaps; Kp from GFZ Potsdam): 7,212 spikes,
// 316 followed by a quake where chance alone gives 305 (1.04x; as many or more by luck about 1 time in 4). The same
// within 1 or 7 days, 100 or 300 km, for M5+, for spikes of 8 or 20 nT, with or without the Kp filter; and quakes came
// just as often in the 72 hours BEFORE a spike. The spikes are space weather and local noise, not quakes.

export const MAG_STATIONS = [
  { code: 'NEW', name: 'Newport, WA', lat: 48.265, lon: -117.123 },
  { code: 'BOU', name: 'Boulder, CO', lat: 40.137, lon: -105.237 },
  { code: 'CMO', name: 'College, AK', lat: 64.874, lon: -147.860 },
  { code: 'SJG', name: 'San Juan, PR', lat: 18.111, lon: -66.150 },
  { code: 'HON', name: 'Honolulu, HI', lat: 21.316, lon: -158.000 },
  { code: 'GUA', name: 'Dededo, Guam', lat: 13.590, lon: 144.870 },
  { code: 'FRN', name: 'Fresno, CA', lat: 37.091, lon: -119.719 },
  { code: 'FRD', name: 'Fredericksburg, VA', lat: 38.205, lon: -77.373 }
];
export const MAGS = {
  THRESHOLD_NT: 12, WINDOW_MIN: 60, KP_MAX: 5,   // as the Anomaly Detector (CONFIG.thresholds.kpStormWarning)
  GAP_H: 24, R_KM: 200, AFTER_H: 72, MIN_MAG: 4.5,
  DAYS: 30,                                        // the page's list
  NORMAL_YEARS: 15                                 // a station's normal chance of a quake, from this many years
};
const MIN = 60e3, H = 3600e3, RAD = Math.PI / 180;
export const kmBetween = (a1, o1, a2, o2) => {
  const a = Math.sin((a2 - a1) * RAD / 2) ** 2 + Math.cos(a1 * RAD) * Math.cos(a2 * RAD) * Math.sin((o2 - o1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
};

// series: one array per station of minute values of H (null where missing), all starting at the same minute.
// Returns one Float32Array per station: for each minute, |change over WINDOW_MIN| minus the median station's (NaN: no data).
export function spikeExcess(series, o = MAGS) {
  const n = Math.max(...series.map(s => s?.length || 0)), w = o.WINDOW_MIN;
  const out = series.map(() => new Float32Array(n).fill(NaN));
  const abs = new Array(series.length);
  for (let t = w; t < n; t++) {
    let m = 0;
    for (let k = 0; k < series.length; k++) {
      const s = series[k], x = s?.[t], y = s?.[t - w];
      abs[k] = x !== null && x !== undefined && y !== null && y !== undefined ? Math.abs(x - y) : null;
      if (abs[k] !== null) m++;
    }
    if (m < 2) continue;
    const sorted = abs.filter(v => v !== null).sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
    for (let k = 0; k < series.length; k++) if (abs[k] !== null) out[k][t] = abs[k] - med;
  }
  return out;
}

// excess: from spikeExcess; t0: time of minute 0 (ms); kpAt(ms) -> Kp or undefined. Returns [{code, time, excess}]:
// the first minute of each spike, with the largest excess before the station has been quiet for GAP_H.
// state (optional, {}): carries the stations' last spikes from one call to the next, for data taken a month at a time.
export function spikeEvents(excess, t0, kpAt, stations = MAG_STATIONS, o = MAGS, state = {}) {
  const events = [];
  excess.forEach((ex, k) => {
    const st = state[stations[k].code] || { last: -Infinity, cur: null };
    let { last, cur } = st;
    for (let t = 0; t < ex.length; t++) {
      const e = ex[t];
      if (!(e >= o.THRESHOLD_NT)) continue;
      const time = t0 + t * MIN, kp = kpAt(time);
      if (kp === undefined || kp >= o.KP_MAX) continue;
      if (time - last > o.GAP_H * H) events.push(cur = { code: stations[k].code, time, excess: +e.toFixed(1) });
      else if (e > cur.excess) cur.excess = +e.toFixed(1);
      last = time;
    }
    state[stations[k].code] = { last, cur };
  });
  return events.sort((a, b) => a.time - b.time);
}

// the counting quakes near a station after a spike (quakes: {time, lat, lon, mag})
export function followUp(ev, station, quakes, now, o = MAGS) {
  const end = ev.time + o.AFTER_H * H;
  const after = quakes.filter(q => q.time > ev.time && q.time <= end && q.mag >= o.MIN_MAG)
    .map(q => ({ time: q.time, mag: q.mag, lat: q.lat, lon: q.lon, km: kmBetween(station.lat, station.lon, q.lat, q.lon) }))
    .filter(q => q.km <= o.R_KM);
  return { quakes: after, pending: now < end };
}

// the chance that any 72 hours bring a counting quake near the station, from its record
export function normalChance(station, quakes, now, o = MAGS) {
  const from = now - o.NORMAL_YEARS * 365.25 * 86400e3;
  const hours = new Set();
  for (const q of quakes) if (q.time >= from && q.time < now && q.mag >= o.MIN_MAG && kmBetween(station.lat, station.lon, q.lat, q.lon) <= o.R_KM) hours.add(Math.floor(q.time / H));
  // the share of hours whose next AFTER_H hours hold one (quakes cluster, so this is less than rate x 72)
  const sorted = [...hours].sort((a, b) => a - b), total = (now - from) / H;
  let covered = 0, reach = -Infinity;
  for (const h of sorted) { const a = Math.max(h - o.AFTER_H, reach), b = h; if (b > a) covered += b - a; reach = Math.max(reach, h); }
  return Math.min(1, covered / total);
}
