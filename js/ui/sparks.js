// Small 24-hour strips under the Kp and solar wind rows of the detector card. Fetched only when the "24 h" button is clicked.
import { fetchKpDay, fetchWindDay } from '../feeds/baseline-feeds.js';

const W = 280, H = 70, PAD = 4;
const hh = (ms) => `${String(new Date(ms).getUTCHours()).padStart(2, '0')}:00`;

function kpSvg(rows) {
  const bw = (W - PAD * 2) / rows.length;
  const bars = rows.map((r, i) => {
    const h = Math.max(2, (r.v / 9) * (H - 18)), color = r.v >= 5 ? '#ef4444' : r.v >= 4 ? '#f59e0b' : '#22c55e';
    return `<rect x="${(PAD + i * bw + 2).toFixed(1)}" y="${(H - 14 - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${color}"><title>Kp ${r.v.toFixed(1)} at ${hh(r.t)} UTC</title></rect>`;
  }).join('');
  const g = (H - 14 - (5 / 9) * (H - 18)).toFixed(1);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Kp index, each 3 hours of the last day">${bars}
    <line x1="${PAD}" x2="${W - PAD}" y1="${g}" y2="${g}" stroke="#ef4444" stroke-dasharray="3 3" stroke-width="0.7" opacity="0.6"/>
    <text x="${PAD}" y="${H - 2}" fill="#64748b" font-size="9">${hh(rows[0].t)}</text><text x="${W - PAD}" y="${H - 2}" text-anchor="end" fill="#64748b" font-size="9">${hh(rows[rows.length - 1].t)} UTC</text></svg>`;
}

function windSvg(pts) {
  const vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = Math.max(50, hi - lo);
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const xy = pts.map(p => `${(PAD + (p.t - t0) / (t1 - t0 || 1) * (W - PAD * 2)).toFixed(1)},${(H - 16 - (p.v - lo) / span * (H - 24)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Solar wind speed over the last day"><polyline points="${xy}" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
    <text x="${PAD}" y="9" fill="#94a3b8" font-size="9">${Math.round(hi)} km/s</text><text x="${PAD}" y="${H - 16}" fill="#94a3b8" font-size="9" dy="-2">${Math.round(lo)}</text>
    <text x="${PAD}" y="${H - 2}" fill="#64748b" font-size="9">${hh(t0)}</text><text x="${W - PAD}" y="${H - 2}" text-anchor="end" fill="#64748b" font-size="9">${hh(t1)} UTC</text></svg>`;
}

export function initSparks() {
  const specs = {
    kp: { load: fetchKpDay, svg: kpSvg, note: 'Each bar is a 3-hour Kp value. Red line is Kp 5, where a geomagnetic storm starts.' },
    wind: { load: fetchWindDay, svg: windSvg, note: 'Speed averaged over 15 minutes. About 300 to 450 km/s is normal; above about 600 is a fast stream.' }
  };
  document.querySelectorAll('.spark-btn').forEach(btn => {
    const key = btn.dataset.spark, box = document.getElementById(key + '-spark'), s = specs[key];
    if (!box || !s) return;
    btn.addEventListener('click', async () => {
      const open = box.hidden;
      box.hidden = !open; btn.classList.toggle('active', open); btn.setAttribute('aria-expanded', String(open));
      if (!open || box.dataset.loaded) return;
      box.textContent = 'Loading the last 24 hours...';
      try { box.innerHTML = s.svg(await s.load()) + `<div class="chart-note">${s.note}</div>`; box.dataset.loaded = '1'; }
      catch { box.textContent = 'The 24-hour data is not available right now.'; }
    });
  });
}
