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
      url: eq.properties.url,
      felt: eq.properties.felt || 0,
      tsunami: eq.properties.tsunami || 0,
      alert: eq.properties.alert || 'none',
      magType: eq.properties.magType || 'ml',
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
    const longWave = rows.filter(r => r.energy === '0.1-0.8nm');
    const source = longWave.length > 0 ? longWave : rows;
    const recent = source.slice(-45);
    const series = recent.map(r => Math.log10(Math.max(1e-9, parseFloat(r.flux))) + 7);
    const latestFlux = source.at(-1) ? parseFloat(source.at(-1).flux) : 1e-7;
    return { latestFlux, series };
  } catch {
    return { latestFlux: 1e-7, series: new Array() };
  }
}

export async function fetchSolarWindSpeed() {
  try {
    const res = await fetch(CONFIG.apis.noaaSolarWind);
    const data = await res.json();
    return parseFloat(data.WindSpeed) || 400;
  } catch {
    return 400;
  }
}

export async function fetchMagnetometerNetwork() {
  const stations = Array.of(
    { code: 'NEW', name: 'Newport, WA', lat: 48.265, lon: -117.123 },
    { code: 'BOU', name: 'Boulder, CO', lat: 40.137, lon: -105.237 },
    { code: 'CMO', name: 'College, AK', lat: 64.874, lon: -147.860 }
  );

  const end = new Date().toISOString();
  const start = new Date(Date.now() - 3600 * 1000).toISOString();

  return Promise.all(stations.map(async (st) => {
    try {
      const url = `${CONFIG.apis.usgsMagHost}?id=${st.code}&type=variation&elements=H&sampling_period=60&starttime=${start}&endtime=${end}&format=json`;
      const res = await fetch(url);
      const data = await res.json();
      const raw = data.values?.at(0)?.values || new Array();
      const clean = raw.filter(v => v !== null && !isNaN(v));
      const baseline = clean.at(0) || 0;
      const normalized = clean.map(v => v - baseline);
      const currentDelta = normalized.at(-1) || 0;
      return { ...st, series: normalized, currentDelta };
    } catch {
      return { ...st, series: new Array(), currentDelta: 0 };
    }
  }));
}

export async function fetchIRISWaveform() {
  const candidates = Array.of(
    { net: 'IU', sta: 'COR', loc: '00', cha: 'BHZ' },
    { net: 'UW', sta: 'RATT', loc: '00', cha: 'HHZ' },
    { net: 'US', sta: 'HAWA', loc: '00', cha: 'BHZ' }
  );

  const end = new Date(Date.now() - 2700000).toISOString().slice(0, 19);
  const start = new Date(Date.now() - 2880000).toISOString().slice(0, 19);

  for (const c of candidates) {
    try {
      const url = `${CONFIG.apis.irisTimeseries}?net=${c.net}&sta=${c.sta}&loc=${c.loc}&cha=${c.cha}&start=${start}&end=${end}&demean=true&decimate=20&output=ascii1`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const text = await res.text();
      const lines = text.split('\n').filter(l => l.trim() && !l.startsWith('TIMESERIES'));
      const vals = lines.map(l => parseFloat(l.trim().split(/\s+/).at(-1))).filter(v => !isNaN(v));
      if (vals.length > 0) return vals.slice(-120);
    } catch {
      continue;
    }
  }
  return new Array();
}

export function getDartBuoyNetwork() {
  return Array.of(
    { id: '46404', name: 'DART Astoria, OR', lat: 45.858, lon: -128.775, depthM: 2745, status: 'Nominal' },
    { id: '46407', name: 'DART Newport, OR', lat: 42.682, lon: -128.828, depthM: 3260, status: 'Nominal' },
    { id: '46411', name: 'DART Mendocino, CA', lat: 39.342, lon: -127.018, depthM: 4252, status: 'Nominal' },
    { id: '46419', name: 'DART Seattle Offshore', lat: 48.798, lon: -129.622, depthM: 2800, status: 'Nominal' },
    { id: '46409', name: 'DART Kodiak, AK', lat: 55.300, lon: -148.500, depthM: 4212, status: 'Nominal' },
    { id: '21413', name: 'DART Southeast Tokyo', lat: 30.515, lon: 152.117, depthM: 5780, status: 'Nominal' }
  );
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
