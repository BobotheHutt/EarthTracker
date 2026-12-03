// The 24-hour "what is normal" views for the live charts. Each is fetched only when someone switches a chart to 24 h,
// straight from the source (nothing stored by us), and cached for a few minutes.
import { CONFIG } from '../config.js';
import { fetchJson } from '../util.js';
import { decodeMiniSeed } from './miniseed.js';

const cache = new Map();
const cached = (key, ms, load) => {
  const c = cache.get(key);
  if (c && Date.now() - c.t < ms) return c.p;
  const p = load().catch(e => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  return p;
};
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };
const hourLabel = (ms) => `${String(new Date(ms).getUTCHours()).padStart(2, '0')}:00`;

// How loud the ground has been, hour by hour, for the last 24 hours at the same station as the live chart.
// Uses the station's 1-sample-per-second channel (about 190 KB for a day; the fast channel would be 3.5 MB).
// Each hour is the average size of the ground motion in it, shown as a multiple of the day's median hour.
export function fetchGsnDay(station) {
  const [net, sta] = String(station || 'IU.ANMO').split('.');
  return cached('gsn:' + net + sta, 600000, async () => {
    const fmt = (ms) => new Date(ms).toISOString().slice(0, 19);
    const end = Date.now() - 60000, start = end - 24 * 3600000;
    const res = await fetch(`${CONFIG.apis.irisDataselect}?net=${net}&sta=${sta}&loc=00&cha=LHZ&start=${fmt(start)}&end=${fmt(end)}`, { signal: AbortSignal.timeout(35000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const { samples, sampleRate } = decodeMiniSeed(await res.arrayBuffer());
    const per = Math.round(sampleRate * 3600);
    if (!sampleRate || samples.length < per * 18) throw new Error('not enough data');
    // hours counted back from the newest sample, so the last bar is the most recent full hour of data
    const bars = [];
    const n = Math.floor(samples.length / per);
    for (let h = 0; h < n; h++) {
      const lo = samples.length - (h + 1) * per, seg = samples.slice(lo, lo + per);
      const mean = seg.reduce((a, v) => a + v, 0) / seg.length;
      bars.unshift(seg.reduce((a, v) => a + Math.abs(v - mean), 0) / seg.length);
    }
    const med = median(bars) || 1;
    const rel = bars.map(v => Math.round((v / med) * 100) / 100);
    const labels = rel.map((_, i) => hourLabel(end - (rel.length - 1 - i) * 3600000 - 1800000));
    return { station: `${net}.${sta}`, labels, rel };
  });
}

// Newport's magnetic field and the Sun's X-ray flux for 24 hours, averaged into 10-minute points.
export function fetchEmDay() {
  return cached('em', 300000, async () => {
    const end = new Date().toISOString().slice(0, 19), start = new Date(Date.now() - 24 * 3600000).toISOString().slice(0, 19);
    const magUrl = `${CONFIG.apis.usgsMagHost}?id=NEW&type=variation&elements=H&sampling_period=60&starttime=${start}&endtime=${end}&format=json`;
    const xrayUrl = CONFIG.apis.noaaXrayFeed.replace('xrays-6-hour', 'xrays-1-day');
    const [m, x] = await Promise.all([fetchJson(magUrl, 30000).catch(() => null), fetchJson(xrayUrl, 30000).catch(() => null)]);
    const step = 10;
    const avg = (arr) => { const out = []; for (let i = 0; i < arr.length; i += step) { const s = arr.slice(i, i + step).filter(Number.isFinite); out.push(s.length ? s.reduce((a, v) => a + v, 0) / s.length : null); } return out; };
    const raw = (m?.values?.at(0)?.values || []).map(v => (v === null || isNaN(v) ? NaN : v));
    const base = median(raw);
    const mag = avg(raw.map(v => v - base));
    const xr = (x || []).filter(r => r.energy === '0.1-0.8nm').map(r => Math.log10(Math.max(1e-9, parseFloat(r.flux))) + 7);
    const xray = avg(xr);
    if (!mag.length && !xray.length) throw new Error('no data');
    const len = Math.max(mag.length, xray.length), now = Date.now();
    const labels = Array.from({ length: len }, (_, i) => hourLabel(now - (len - 1 - i) * step * 60000) .replace(':00', ':' + String(new Date(now - (len - 1 - i) * step * 60000).getUTCMinutes()).padStart(2, '0')));
    const pad = (a) => Array.from({ length: len }, (_, i) => a[a.length - len + i] ?? null);
    return { labels, mag: pad(mag), xray: pad(xray) };
  });
}
