import { CONFIG } from '../config.js';
import { fetchJson } from '../util.js';
import { decodeMiniSeed } from './miniseed.js';

const GEONET_QUAKES = "https://api.geonet.org.nz/quake?MMI=-1";
const emscHost = "www.seismicportal." + "eu";

// Two catalogs' records count as the same quake when they are within 30 s, 50 km and one magnitude unit of each other. The
// magnitude check matters now that tiny quakes are included: an M2.5 must not be dropped as a copy of an unrelated M0.5 nearby.
export async function fetchUSGSData() {
  const startIso = new Date(Date.now() - 86400000).toISOString().slice(0, 19);
  const emscUrl = `https://${emscHost}/fdsnws/event/1/query?format=json&limit=500&minmag=2.0&start=${startIso}`;

  const [usgsRes, emscRes, nzRes] = await Promise.allSettled(Array.of(
    fetchJson(CONFIG.apis.usgsFeed),
    fetchJson(emscUrl),
    fetchJson(GEONET_QUAKES)
  ));

  if (usgsRes.status === 'rejected' && emscRes.status === 'rejected') throw new Error('USGS and EMSC feeds both unavailable');

  const merged = new Map();

  if (usgsRes.status === 'fulfilled' && usgsRes.value?.features) {
    usgsRes.value.features.forEach(eq => {
      if (!Number.isFinite(eq.properties.mag)) return;
      const [lon, lat, depth] = eq.geometry.coordinates;
      merged.set(eq.id, {
        id: eq.id,
        mag: eq.properties.mag,
        place: eq.properties.place,
        time: eq.properties.time,
        url: eq.properties.url,
        felt: eq.properties.felt || 0,
        tsunami: eq.properties.tsunami || 0,
        alert: eq.properties.alert || 'none',
        magType: eq.properties.magType || 'ml',
        type: eq.properties.type || 'earthquake',   // USGS also lists quarry blasts and explosions; the clustering skips them
        ageSec: Math.max(0, (Date.now() - eq.properties.time) / 1000),
        lat, lon, depth
      });
    });
  }

  if (emscRes.status === 'fulfilled' && emscRes.value?.features) {
    emscRes.value.features.forEach(eq => {
      const [lon, lat, depth] = eq.geometry.coordinates;
      const timeMs = new Date(eq.properties.time).getTime();
      const emscMag = parseFloat(eq.properties.mag);
      if (!Number.isFinite(emscMag) || !Number.isFinite(timeMs)) return;
      const isDuplicate = Array.from(merged.values()).some(u =>
        Math.abs(u.time - timeMs) < 30000 && Math.abs(u.mag - emscMag) < 1 && calculateDistance(u.lat, u.lon, lat, lon) < 50
      );
      if (!isDuplicate) {
        const id = `emsc-${eq.properties.unid || eq.id || timeMs}`;
        merged.set(id, {
          id,
          mag: emscMag,
          place: eq.properties.flynn_region || 'Unknown region',
          time: timeMs,
          url: `https://www.seismicportal.eu/eventdetails.html?unid=${eq.properties.unid}`,
          felt: 0,
          tsunami: 0,
          alert: 'none',
          magType: eq.properties.magtype || 'm',
          ageSec: Math.max(0, (Date.now() - timeMs) / 1000),
          lat, lon, depth: Math.abs(depth) || 10
        });
      }
    });
  }

  // New Zealand's own network (GeoNet) records small quakes USGS and EMSC leave out, including ones below M1. Optional: if it is down, nothing else changes.
  if (nzRes.status === 'fulfilled' && nzRes.value?.features) {
    const have = Array.from(merged.values());
    nzRes.value.features.forEach(f => {
      const p = f.properties || {};
      const [lon, lat] = f.geometry?.coordinates || [];
      const timeMs = new Date(p.time).getTime();
      const mag = Number(p.magnitude);
      if (!Number.isFinite(mag) || !Number.isFinite(timeMs) || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
      if (Date.now() - timeMs > 86400000) return;
      const dup = have.some(u => Math.abs(u.time - timeMs) < 30000 && Math.abs(u.mag - mag) < 1 && calculateDistance(u.lat, u.lon, lat, lon) < 50);
      if (dup) return;
      const id = `geonet-${p.publicID}`;
      merged.set(id, {
        id, mag: Math.round(mag * 10) / 10, place: p.locality ? `${p.locality}, New Zealand` : 'New Zealand',
        time: timeMs, url: `https://www.geonet.org.nz/earthquake/${encodeURIComponent(p.publicID)}`,
        felt: 0, tsunami: 0, alert: 'none', magType: 'ml',
        ageSec: Math.max(0, (Date.now() - timeMs) / 1000), lat, lon, depth: Math.abs(Number(p.depth)) || 10
      });
    });
  }

  return Array.from(merged.values());
}

// GSN stations tried in order. Coordinates are used to attribute a waveform
// trigger to the right tectonic zone.
const GSN_CANDIDATES = Array.of(
  { net: 'IU', sta: 'ANMO', loc: '00', cha: 'BHZ', lat: 34.946, lon: -106.457 },
  { net: 'IU', sta: 'COR', loc: '00', cha: 'BHZ', lat: 44.586, lon: -123.305 },
  { net: 'IU', sta: 'HRV', loc: '00', cha: 'BHZ', lat: 42.506, lon: -71.558 }
);

// IRIS retired its ascii timeseries service; EarthScope serves miniSEED via FDSN dataselect.
export async function fetchIRISWaveform() {
  const fmt = (ms) => new Date(ms).toISOString().slice(0, 19);
  const end = Date.now() - 60000;       // data lags real time by ~1 min
  const start = end - 600000;           // 10-minute window
  const attempt = async (c) => {
    const url = `${CONFIG.apis.irisDataselect}?net=${c.net}&sta=${c.sta}&loc=${c.loc}&cha=${c.cha}&start=${fmt(start)}&end=${fmt(end)}`;
    // EarthScope can take ~10 s to answer when busy, so allow plenty of time (the other feeds don't wait for this one).
    const res = await fetch(url, { signal: AbortSignal.timeout(35000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${c.sta}`);
    const { samples, sampleRate } = decodeMiniSeed(await res.arrayBuffer());
    if (samples.length < 200 || !sampleRate) throw new Error(`no data ${c.sta}`);

    const mean = samples.reduce((a, v) => a + v, 0) / samples.length;
    const demeaned = samples.map(v => v - mean);

    // Per-second mean |amplitude| envelope: used by the worker for STA/LTA.
    const perSec = Math.max(1, Math.round(sampleRate));
    const envelope = new Array();
    for (let i = 0; i + perSec <= demeaned.length; i += perSec) {
      let sum = 0;
      for (let j = 0; j < perSec; j++) sum += Math.abs(demeaned[i + j]);
      envelope.push(sum / perSec);
    }

    // Chart trace: 150 points, keeping the largest-magnitude sample in each bin so spikes survive.
    const bins = 150;
    const binSize = Math.max(1, Math.floor(demeaned.length / bins));
    const trace = new Array();
    for (let i = 0; i + binSize <= demeaned.length; i += binSize) {
      let peak = demeaned[i];
      for (let j = 1; j < binSize; j++) if (Math.abs(demeaned[i + j]) > Math.abs(peak)) peak = demeaned[i + j];
      trace.push(peak);
    }
    return { station: `${c.net}.${c.sta}`, lat: c.lat, lon: c.lon, samples: trace, envelope };
  };

  // Ask the first station; only if it is slow (8 s) or fails do we also try the next, and so on. This is gentler on
  // EarthScope's free service than asking all three every minute (which can get a visitor rate-limited with a 429).
  let done = false;
  const staggered = (c, i) => new Promise(r => setTimeout(r, i * 8000)).then(() => {
    if (done) throw new Error('not needed');
    return attempt(c);
  });
  try {
    const result = await Promise.any(GSN_CANDIDATES.map(staggered));
    done = true;
    return result;
  } catch {
    done = true;
    return { station: 'GSN', lat: null, lon: null, samples: new Array(), envelope: new Array() };
  }
}

export async function fetchTectonicBoundaries() {
  try {
    return await fetchJson(CONFIG.apis.tectonicPlates, 30000);
  } catch { return null; }
}

export function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
