import { distanceKm } from '../worker/regions.js';

// Which recent quakes could have sent a tsunami to this buoy, and when would it arrive?
// A deep-ocean tsunami travels at roughly 210 m/s (about 760 km/h), so we give a window of 630-850 km/h.
// Only large, shallow quakes count: M6.5+ at 100 km depth or less.
export const MIN_MAG = 6.5;
export const MAX_DEPTH_KM = 100;
export const FAST_KMH = 850;
export const SLOW_KMH = 630;
const MAX_KM = 14000;

export function tsunamiCauses(buoy, quakes, referenceMs) {
  return quakes
    .filter(q => q.mag >= MIN_MAG && q.depth <= MAX_DEPTH_KM && q.time <= referenceMs && referenceMs - q.time < 36 * 3600000)
    .map(q => {
      const km = distanceKm(q.lat, q.lon, buoy.lat, buoy.lon);
      return { quake: q, km, earliest: q.time + km / FAST_KMH * 3600000, latest: q.time + km / SLOW_KMH * 3600000 };
    })
    .filter(c => c.km <= MAX_KM)
    .sort((a, b) => a.earliest - b.earliest);
}

// Estimated tsunami front for one quake: between how far the fastest and the slowest plausible wave has gone.
// Returns null unless the quake is large, shallow and recent (the front is only drawn for 36 hours).
export function bandRadii(quake, nowMs) {
  if (quake.mag < MIN_MAG || quake.depth > MAX_DEPTH_KM) return null;
  const hours = (nowMs - quake.time) / 3600000;
  if (hours < 0 || hours > 36) return null;
  return { hours, innerKm: hours * SLOW_KMH, outerKm: hours * FAST_KMH };
}
