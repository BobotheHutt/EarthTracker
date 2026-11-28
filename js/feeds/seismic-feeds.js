import { CONFIG } from '../config.js';

export async function fetchUSGSData() {
  const response = await fetch(CONFIG.apis.usgsFeed);
  const data = await response.json();

  return data.features.map(eq => {
    const coords = eq.geometry.coordinates;
    const lon = coords.at(0);
    const lat = coords.at(1);
    const depth = coords.at(2);
    const ageSec = Math.max(0, (Date.now() - eq.properties.time) / 1000);

    return {
      id: eq.id,
      mag: eq.properties.mag,
      place: eq.properties.place,
      time: eq.properties.time,
      url: eq.properties.url,
      felt: eq.properties.felt || 0,
      tsunami: eq.properties.tsunami || 0,
      alert: eq.properties.alert || 'none',
      magType: eq.properties.magType || 'ml',
      ageSec,
      lat,
      lon,
      depth
    };
  });
}

export async function fetchIRISWaveform() {
  const candidates = Array.of(
    { net: 'IU', sta: 'ANMO', loc: '00', cha: 'BHZ' },
    { net: 'IU', sta: 'COR', loc: '00', cha: 'BHZ' },
    { net: 'US', sta: 'HAWA', loc: '00', cha: 'BHZ' }
  );

  // Query a 60-second window from 3 hours ago using IRIS timeseries format=ascii1
  const end = new Date(Date.now() - 10800000).toISOString().slice(0, 19);
  const start = new Date(Date.now() - 10860000).toISOString().slice(0, 19);

  for (const c of candidates) {
    try {
      const url = `${CONFIG.apis.irisTimeseries}?net=${c.net}&sta=${c.sta}&loc=${c.loc}&cha=${c.cha}&start=${start}&end=${end}&demean=true&format=ascii1`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const text = await res.text();
      const lines = text.split('\n').filter(l => l.trim() && !l.startsWith('TIMESERIES'));
      const vals = lines.map(l => parseFloat(l.trim().split(/\s+/).at(-1))).filter(v => !isNaN(v));
      if (vals.length > 0) {
        const step = Math.max(1, Math.floor(vals.length / 120));
        const sampled = vals.filter((_, idx) => idx % step === 0).slice(-120);
        return { station: `${c.net}.${c.sta}`, samples: sampled };
      }
    } catch {
      continue;
    }
  }
  return { station: 'GSN', samples: new Array() };
}

export async function fetchTectonicBoundaries() {
  try {
    const response = await fetch(CONFIG.apis.tectonicPlates);
    return await response.json();
  } catch {
    return null;
  }
}

export function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
