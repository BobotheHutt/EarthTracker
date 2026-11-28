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

    return {
      id: eq.id,
      mag: eq.properties.mag,
      place: eq.properties.place,
      time: eq.properties.time,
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

  return recent.map(row => ({
    timestamp: String(row.at(0)).slice(11, 16),
    kp: parseFloat(row.at(1))
  }));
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
