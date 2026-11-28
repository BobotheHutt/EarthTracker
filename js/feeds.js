import { CONFIG } from './config.js';

export async function fetchUSGSData() {
  const response = await fetch(CONFIG.apis.usgsFeed);
  const data = await response.json();

  return data.features.map(eq => {
    const coords = eq.geometry.coordinates;
    const lon = coords.at(0);
    const lat = coords.at(1);
    const depth = coords.at(2);
    const distanceKm = calculateDistance(CONFIG.station.lat, CONFIG.station.lon, lat, lon);
    const ageSec = Math.max(0, (Date.now() - eq.properties.time) / 1000);

    return {
      id: eq.id,
      mag: eq.properties.mag,
      place: eq.properties.place,
      time: eq.properties.time,
      ageSec,
      lat,
      lon,
      depth,
      distanceKm,
      pWaveEtaSec: Math.round(distanceKm / 6.0),
      sWaveEtaSec: Math.round(distanceKm / 3.5)
    };
  });
}

export async function fetchNOAAKpIndex() {
  const response = await fetch(CONFIG.apis.noaaKpFeed);
  const rows = await response.json();
  const recent = rows.slice(-8);

  return recent.map(row => {
    const timeStr = Array.isArray(row) ? row.at(0) : row.time_tag;
    const kpVal = Array.isArray(row) ? row.at(1) : row.Kp;
    return {
      timestamp: String(timeStr).slice(11, 16),
      kp: parseFloat(kpVal)
    };
  });
}

export async function fetchNOAAXrayFlux() {
  try {
    const response = await fetch(CONFIG.apis.noaaXrayFeed);
    const rows = await response.json();
    const latest = rows.at(-1);
    return latest ? parseFloat(latest.flux) : 1e-7;
  } catch {
    return 1e-7;
  }
}

export async function fetchUSGSMagnetometer() {
  try {
    const end = new Date().toISOString();
    const start = new Date(Date.now() - 3600 * 1000).toISOString();
    const url = `${CONFIG.apis.usgsMagFeed}&starttime=${start}&endtime=${end}&format=json`;
    const response = await fetch(url);
    const data = await response.json();
    const values = data.values?.at(0)?.values || new Array();
    return values.filter(v => v !== null && !isNaN(v)).slice(-40);
  } catch {
    return new Array();
  }
}

export async function fetchTectonicBoundaries() {
  try {
    const response = await fetch(CONFIG.apis.tectonicPlates);
    return await response.json();
  } catch {
    return null;
  }
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
