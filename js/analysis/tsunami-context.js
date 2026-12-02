import { distanceKm } from '../worker/regions.js';
import { fieldFor, hoursTo } from './travel-time.js';

// Which recent quakes could have sent a tsunami to this buoy, and when would it arrive?
// Arrival time comes from a sea-route travel-time model over real ocean depth (travel-time.js), with a window of
// 7% early to 12% late around it (the depth grid is coarse and shallow water near coasts slows the wave).
// Until the depth data has loaded, a deep-ocean speed of roughly 210 m/s (about 760 km/h) is used, as a 630-850 km/h window.
// Only large, shallow quakes count: M6.5+ at 100 km depth or less.
export const MIN_MAG = 6.5;
export const MAX_DEPTH_KM = 100;
export const FAST_KMH = 850;
export const SLOW_KMH = 630;
export const EARLY = 0.93, LATE = 1.12;
const MAX_KM = 14000;

export const qualifies = (q, nowMs) => q.mag >= MIN_MAG && q.depth <= MAX_DEPTH_KM && q.time <= nowMs && nowMs - q.time < 36 * 3600000;

export function tsunamiCauses(buoy, quakes, referenceMs) {
  const out = [];
  for (const q of quakes) {
    if (!qualifies(q, referenceMs)) continue;
    const km = distanceKm(q.lat, q.lon, buoy.lat, buoy.lon);
    const field = fieldFor(q);
    if (field) {
      const h = hoursTo(field, buoy.lat, buoy.lon);
      if (h === null) continue; // no sea route from this quake to this buoy
      out.push({ quake: q, km, hours: h, route: true, earliest: q.time + h * EARLY * 3600000, latest: q.time + h * LATE * 3600000 });
    } else if (km <= MAX_KM) {
      out.push({ quake: q, km, route: false, earliest: q.time + km / FAST_KMH * 3600000, latest: q.time + km / SLOW_KMH * 3600000 });
    }
  }
  return out.sort((a, b) => a.earliest - b.earliest);
}

// Estimated tsunami front for one quake: between how far the fastest and the slowest plausible wave has gone.
// Returns null unless the quake is large, shallow and recent (the front is only drawn for 36 hours).
export function bandRadii(quake, nowMs) {
  if (quake.mag < MIN_MAG || quake.depth > MAX_DEPTH_KM) return null;
  const hours = (nowMs - quake.time) / 3600000;
  if (hours < 0 || hours > 36) return null;
  return { hours, innerKm: hours * SLOW_KMH, outerKm: hours * FAST_KMH };
}
