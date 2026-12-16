import { CONFIG } from '../config.js';
import { fetchJson } from '../util.js';
import { DART_STATIONS } from './dart-stations.js';
import { MAG_STATIONS } from '../analysis/mag-spikes.js';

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
    const latestFlux = source.at(-1) ? parseFloat(source.at(-1).flux) : NaN;
    return { latestFlux: Number.isFinite(latestFlux) ? latestFlux : null, series };
  } catch {
    return { latestFlux: null, series: new Array() };
  }
}

export async function fetchSolarWindSpeed() {
  try {
    const data = await fetchJson(CONFIG.apis.noaaSolarWind);
    // Feed is an array like [{"proton_speed": 522, "time_tag": "..."}]; older format used {WindSpeed}.
    const row = Array.isArray(data) ? data.at(-1) : data;
    const speed = parseFloat(row?.proton_speed ?? row?.WindSpeed);
    return Number.isFinite(speed) ? speed : null;
  } catch {
    return null;
  }
}

export async function fetchMagnetometerNetwork() {
  const stations = MAG_STATIONS;   // shared with the Magnetic spikes research view and its backtest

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
  return DART_STATIONS;
}
