import { CONFIG } from '../config.js';

const emscHost = "www.seismicportal." + "eu";

export async function fetchUSGSData() {
  const startIso = new Date(Date.now() - 86400000).toISOString().slice(0, 19);
  const emscUrl = `https://${emscHost}/fdsnws/event/1/query?format=json&limit=100&minmag=2.0&start=${startIso}`;

  const [usgsRes, emscRes] = await Promise.allSettled(Array.of(
    fetch(CONFIG.apis.usgsFeed).then(r => r.json()),
    fetch(emscUrl).then(r => r.json())
  ));

  const merged = new Map();

  if (usgsRes.status === 'fulfilled' && usgsRes.value?.features) {
    usgsRes.value.features.forEach(eq => {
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
        ageSec: Math.max(0, (Date.now() - eq.properties.time) / 1000),
        lat, lon, depth
      });
    });
  }

  if (emscRes.status === 'fulfilled' && emscRes.value?.features) {
    emscRes.value.features.forEach(eq => {
      const [lon, lat, depth] = eq.geometry.coordinates;
      const timeMs = new Date(eq.properties.time).getTime();
      const isDuplicate = Array.from(merged.values()).some(u =>
        Math.abs(u.time - timeMs) < 30000 && calculateDistance(u.lat, u.lon, lat, lon) < 50
      );
      if (!isDuplicate) {
        const id = eq.id || `emsc-${timeMs}`;
        merged.set(id, {
          id,
          mag: parseFloat(eq.properties.mag),
          place: eq.properties.flynn_region || 'Euro-Med Region',
          time: timeMs,
          url: `https://seismicportal.eu{eq.properties.unid}`,
          felt: 0,
          tsunami: 0,
          alert: 'none',
          magType: eq.properties.magtype || 'm',
          ageSec: Math.max(0, (Date.now() - timeMs) / 1000),
          lat, lon, depth: depth || 10
        });
      }
    });
  }

  return Array.from(merged.values());
}

export async function fetchIRISWaveform() {
  const candidates = Array.of(
    { net: 'IU', sta: 'ANMO', loc: '00', cha: 'BHZ' },
    { net: 'IU', sta: 'COR', loc: '00', cha: 'BHZ' },
    { net: 'US', sta: 'HAWA', loc: '00', cha: 'BHZ' }
  );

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
        return { station: `${c.net}.${c.sta}`, samples: vals.filter((_, idx) => idx % step === 0).slice(-120) };
      }
    } catch { continue; }
  }
  return { station: 'GSN', samples: new Array() };
}

export async function fetchTectonicBoundaries() {
  try {
    const response = await fetch(CONFIG.apis.tectonicPlates);
    return await response.json();
  } catch { return null; }
}

export function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
