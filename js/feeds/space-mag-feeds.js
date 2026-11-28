import { CONFIG } from '../config.js';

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
      return { ...st, series: normalized, currentDelta: normalized.at(-1) || 0 };
    } catch {
      return { ...st, series: new Array(), currentDelta: 0 };
    }
  }));
}

export function getDartBuoyNetwork() {
  return Array.of(
    { id: '46404', name: 'DART Astoria, OR', lat: 45.858, lon: -128.775, depthM: 2745 },
    { id: '46407', name: 'DART Newport, OR', lat: 42.682, lon: -128.828, depthM: 3260 },
    { id: '46411', name: 'DART Mendocino, CA', lat: 39.342, lon: -127.018, depthM: 4252 },
    { id: '46419', name: 'DART Seattle Offshore', lat: 48.798, lon: -129.622, depthM: 2800 },
    { id: '46409', name: 'DART Kodiak, AK', lat: 55.300, lon: -148.500, depthM: 4212 },
    { id: '21413', name: 'DART Southeast Tokyo', lat: 30.515, lon: 152.117, depthM: 5780 }
  );
}
