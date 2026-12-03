import { escapeHtml, timeAgo } from '../util.js';
import { guardianLinkHtml, guardianStatus } from './guardian.js';

const fmt = (n, d = 1) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (n) => `${n >= 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
const hhmm = (ms) => new Date(ms).toISOString().slice(5, 16).replace('T', ' ') + ' UTC';

// Decide the status shown for a buoy: NOAA's own event mode first, then our tide-corrected signal,
// and the arrival-time context from large nearby quakes keeps ordinary noise from looking like a tsunami.
export function buoyStatus(analysis, causes) {
  if (!analysis) return { level: 'unknown', text: 'No recent data' };
  const reference = analysis.endT * 1000;
  const arrived = causes.find(c => c.earliest <= reference);
  if (analysis.event) return { level: 'alert', text: 'NOAA event mode', detail: 'NOAA switched this buoy to fast recording.' };
  if (analysis.consecutive && arrived) return { level: 'alert', text: 'Possible tsunami signal', detail: 'Unusual readings after a large quake, within the time a tsunami could arrive.' };
  if (analysis.consecutive || analysis.watch) {
    return { level: 'watch', text: 'Unusual reading', detail: arrived ? 'A large quake is nearby, so this could be a small tsunami.' : 'No large quake nearby, so this is most likely weather or noise.' };
  }
  return { level: 'ok', text: 'Normal' };
}

function chartSvg(analysis, causes) {
  const W = 300, H = 92, padL = 30, padR = 6, padT = 6, padB = 16;
  const s = analysis.series; if (s.length < 2) return '';
  const t0 = analysis.endT - 12 * 3600, t1 = analysis.endT;
  const lim = Math.max(analysis.threshold * 1.4, analysis.peak * 1.15, 4);
  const x = (t) => padL + (t - t0) / (t1 - t0) * (W - padL - padR);
  const y = (cm) => padT + (1 - (cm + lim) / (2 * lim)) * (H - padT - padB);
  const line = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(Math.max(-lim, Math.min(lim, p.cm))).toFixed(1)}`).join('');
  let band = '';
  for (const c of causes.slice(0, 1)) {
    const a = Math.max(t0, c.earliest / 1000), b = Math.min(t1, c.latest / 1000);
    if (b > a) band = `<rect x="${x(a).toFixed(1)}" y="${padT}" width="${(x(b) - x(a)).toFixed(1)}" height="${H - padT - padB}" fill="#ec4899" opacity="0.18"><title>Expected tsunami arrival window</title></rect>`;
  }
  return `<svg class="buoy-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tide-corrected buoy reading over the last 12 hours">
    ${band}
    <line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" stroke="#475569" stroke-width="1"/>
    <line x1="${padL}" x2="${W - padR}" y1="${y(analysis.threshold)}" y2="${y(analysis.threshold)}" stroke="#f59e0b" stroke-width="1" stroke-dasharray="3,3"/>
    <line x1="${padL}" x2="${W - padR}" y1="${y(-analysis.threshold)}" y2="${y(-analysis.threshold)}" stroke="#f59e0b" stroke-width="1" stroke-dasharray="3,3"/>
    <path d="${line}" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
    <text x="2" y="${y(analysis.threshold) + 3}" fill="#94a3b8" font-size="8">+${fmt(analysis.threshold, 0)}</text>
    <text x="2" y="${y(0) + 3}" fill="#94a3b8" font-size="8">0 cm</text>
    <text x="2" y="${y(-analysis.threshold) + 3}" fill="#94a3b8" font-size="8">−${fmt(analysis.threshold, 0)}</text>
    <text x="${padL}" y="${H - 3}" fill="#94a3b8" font-size="8">12 h earlier</text>
    <text x="${W - padR}" y="${H - 3}" fill="#94a3b8" font-size="8" text-anchor="end">latest report</text>
  </svg>`;
}

// When could the tsunami from this quake reach the buoy, counted from now?
function arrivalText(c) {
  const now = Date.now(), h = 3600000;
  if (now < c.earliest) return `A tsunami could reach this buoy in about ${fmt((c.earliest - now) / h)}–${fmt((c.latest - now) / h)} h`;
  if (now <= c.latest) return `A tsunami could be reaching this buoy now (the window ends in about ${fmt((c.latest - now) / h)} h)`;
  return `The estimated arrival window passed about ${fmt((now - c.latest) / h)} h ago`;
}

// The fast (1-minute / 15-second) data NOAA records in event mode, with the quake time and the expected arrival band.
// The scale ignores the first minutes' shaking spike so the small waves after it stay visible.
function eventChartSvg(ev, causes) {
  const s = ev.series; if (!s || s.length < 10) return '';
  const W = 300, H = 92, padL = 30, padR = 6, padT = 6, padB = 16;
  const t0 = ev.from, t1 = ev.to;
  const sorted = s.map(p => Math.abs(p.cm)).sort((a, b) => a - b);
  const lim = Math.max(4, sorted[Math.floor(sorted.length * 0.97)] * 1.6);
  const x = (t) => padL + (t - t0) / (t1 - t0) * (W - padL - padR);
  const y = (cm) => padT + (1 - (cm + lim) / (2 * lim)) * (H - padT - padB);
  const line = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(Math.max(-lim, Math.min(lim, p.cm))).toFixed(1)}`).join('');
  const clipped = s.some(p => Math.abs(p.cm) > lim);
  let marks = '';
  const c = causes[0];
  if (c) {
    const q = c.quake.time / 1000;
    if (q >= t0 && q <= t1) marks += `<line x1="${x(q).toFixed(1)}" x2="${x(q).toFixed(1)}" y1="${padT}" y2="${H - padB}" stroke="#ef4444" stroke-width="1" stroke-dasharray="2,2"><title>Quake</title></line>`;
    const a = Math.max(t0, c.earliest / 1000), b = Math.min(t1, c.latest / 1000);
    if (b > a) marks += `<rect x="${x(a).toFixed(1)}" y="${padT}" width="${(x(b) - x(a)).toFixed(1)}" height="${H - padT - padB}" fill="#ec4899" opacity="0.18"><title>Expected tsunami arrival window</title></rect>`;
  }
  return `<svg class="buoy-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Buoy waveform recorded by NOAA in event mode">
    ${marks}
    <line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" stroke="#475569" stroke-width="1"/>
    <path d="${line}" fill="none" stroke="#38bdf8" stroke-width="1"/>
    <text x="2" y="${y(lim) + 8}" fill="#94a3b8" font-size="8">+${fmt(lim, 0)}</text>
    <text x="2" y="${y(0) + 3}" fill="#94a3b8" font-size="8">0 cm</text>
    <text x="2" y="${y(-lim) - 1}" fill="#94a3b8" font-size="8">−${fmt(lim, 0)}</text>
    <text x="${padL}" y="${H - 3}" fill="#94a3b8" font-size="8">${hhmm(t0 * 1000).slice(6)}</text>
    <text x="${W - padR}" y="${H - 3}" fill="#94a3b8" font-size="8" text-anchor="end">${hhmm(t1 * 1000).slice(6)}${clipped ? ' · big swings clipped' : ''}</text>
  </svg>`;
}

export function buoyCardHtml(buoy, state, causes) {
  const head = `
    <div class="buoy-title">NOAA DART buoy ${escapeHtml(buoy.id)}</div>
    <div class="buoy-sub">${escapeHtml(buoy.name)}</div>`;
  const link = `<a class="buoy-link" href="https://www.ndbc.noaa.gov/station_page.php?station=${encodeURIComponent(buoy.id)}" target="_blank" rel="noopener noreferrer">NOAA station page ↗</a>`;
  if (state.loading) return `<div class="buoy-card">${head}<div class="buoy-note">Loading live readings…</div></div>`;
  if (state.error) return `<div class="buoy-card">${head}<div class="buoy-note">Live readings aren't available right now.</div>${link}</div>`;
  const a = state.analysis;
  if (!a) return `<div class="buoy-card">${head}<div class="buoy-note">Not enough recent data from this buoy to analyze (it may be offline).</div>${link}</div>`;

  const st = buoyStatus(a, causes);
  const ageH = (Date.now() / 1000 - a.latest.t) / 3600;
  const stale = ageH > 24 ? `<span class="buoy-stale"> (old)</span>` : '';
  const cause = causes[0];
  const causeLine = cause
    ? `<div class="buoy-note">Large quake: <strong style="color:#ef4444">M${cause.quake.mag.toFixed(1)}</strong> ${escapeHtml(cause.quake.place)}, ${fmt(cause.km, 0)} km away${cause.route ? ` (about ${fmt(cause.hours)} h by sea route)` : ''}. ${arrivalText(cause)} (pink band on the chart).${guardianStatus(cause.quake) ? `<br>🛰 ${escapeHtml(guardianStatus(cause.quake))}` : ''}${guardianLinkHtml(cause.quake) ? `<br>${guardianLinkHtml(cause.quake)}` : ''}</div>`
    : '';
  const eventLine = a.event
    ? `<div class="buoy-note">NOAA recorded much faster (every minute or 15 seconds) from ${hhmm(a.event.from * 1000)} to ${hhmm(a.event.to * 1000)}. Biggest swing in that data: <strong>${fmt(a.event.peakCm, 0)} cm</strong> (the first minutes can include shaking from the quake itself).</div>`
    : '';
  return `<div class="buoy-card">${head}
    <div class="buoy-status ${st.level}"><span class="dot"></span>${escapeHtml(st.text)}</div>
    ${st.detail ? `<div class="buoy-detail">${escapeHtml(st.detail)}</div>` : ''}
    <div class="inspector-grid">
      <div class="inspector-cell"><span>Water height</span><strong>${fmt(a.latest.heightM, 3)} m</strong></div>
      <div class="inspector-cell"><span>Last report</span><strong>${timeAgo(a.latest.t * 1000)}${stale}</strong></div>
      <div class="inspector-cell"><span>Tide-corrected</span><strong>${signed(a.latest.residualCm)} cm</strong></div>
      <div class="inspector-cell"><span>Normal wobble</span><strong>±${fmt(Math.max(a.sigma, 0.1))} cm</strong></div>
    </div>
    ${chartSvg(a, causes)}
    ${causeLine}${eventLine}
    ${a.event ? `<div class="buoy-subhead">NOAA's fast recording (event mode)</div>${eventChartSvg(a.event, causes)}` : ''}
    <div class="buoy-foot">Tide-corrected values come from our own experimental tide model, fitted to this buoy's last ${Math.round(a.spanDays)} days. ${link}</div>
  </div>`;
}
