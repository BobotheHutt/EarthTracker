import { CONFIG } from '../config.js';
import { fetchJson } from '../util.js';

export async function fetchNOAAKpIndex() {
  let rows;
  try { rows = await fetchJson(CONFIG.apis.noaaKpFeed); } catch { return new Array(); }
  const recent = rows.slice(-8);

  return recent.map(row => {
    const timeStr = Array.isArray(row) ? row.at(0) : row.time_tag;
    const kpVal = Array.isArray(row) ? row.at(1) : row.Kp;
    return { timestamp: String(timeStr).slice(11, 16), kp: parseFloat(kpVal) };
  });
}

export async function fetchNOAAXrayFlux() {
  try {
    const rows = await fetchJson(CONFIG.apis.noaaXrayFeed);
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
    const data = await fetchJson(CONFIG.apis.noaaSolarWind);
    // Feed is an array like [{"proton_speed": 522, "time_tag": "..."}]; older format used {WindSpeed}.
    const row = Array.isArray(data) ? data.at(-1) : data;
    return parseFloat(row?.proton_speed ?? row?.WindSpeed) || 400;
  } catch {
    return 400;
  }
}

export async function fetchMagnetometerNetwork() {
  const stations = Array.of(
    { code: 'NEW', name: 'Newport, WA', lat: 48.265, lon: -117.123 },
    { code: 'BOU', name: 'Boulder, CO', lat: 40.137, lon: -105.237 },
    { code: 'CMO', name: 'College, AK', lat: 64.874, lon: -147.860 },
    { code: 'SJG', name: 'San Juan, PR', lat: 18.111, lon: -66.150 },
    { code: 'HON', name: 'Honolulu, HI', lat: 21.316, lon: -158.000 },
    { code: 'GUA', name: 'Dededo, Guam', lat: 13.590, lon: 144.870 },
    { code: 'FRN', name: 'Fresno, CA', lat: 37.091, lon: -119.719 },
    { code: 'FRD', name: 'Fredericksburg, VA', lat: 38.205, lon: -77.373 }
  );

  const end = new Date().toISOString();
  const start = new Date(Date.now() - 3600 * 1000).toISOString();

  return Promise.all(stations.map(async (st) => {
    try {
      const url = `${CONFIG.apis.usgsMagHost}?id=${st.code}&type=variation&elements=H&sampling_period=60&starttime=${start}&endtime=${end}&format=json`;
      const data = await fetchJson(url);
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
    { id: '46409', name: 'DART Kodiak, AK', lat: 55.300, lon: -148.500, depthM: 4212 },
    { id: '21413', name: 'DART Southeast Tokyo', lat: 30.515, lon: 152.117, depthM: 5780 },
    { id: '32412', name: 'DART Lima Offshore (Peru/Chile)', lat: -17.975, lon: -86.392, depthM: 4320 },
    { id: '55012', name: 'DART Coral Sea (Australia/NZ)', lat: -15.664, lon: 158.453, depthM: 4500 },
    { id: '41421', name: 'DART Mid-Atlantic Ridge', lat: 23.400, lon: -43.900, depthM: 4850 },
    { id: '23401', name: 'DART Phuket (Indian Ocean)', lat: 8.905, lon: 88.545, depthM: 3500 }
  );
}
