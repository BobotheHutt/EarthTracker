// Research view "Magnetic spikes": did the Anomaly Detector's magnetometer spikes come before quakes near the station?
// The 8 USGS observatories with a 200 km circle each, the spikes of the past 30 days and what followed each (from the daily
// file daily/<day>/magspikes.json.gz; js/analysis/mag-spikes.js has the rule and the 15-year backtest), and each
// station's reading now from the live feed.
import { MAGS } from '../analysis/mag-spikes.js';
import { fetchBytes } from './history-layer.js';
import { wrapLon } from './wrap.js';
import { escapeHtml } from '../util.js';

const H = 3600e3, GLITCH_NT = 2000;   // more than any natural change in an hour: a fault in the data, which the rule counts all the same
const fmtTime = (t) => new Date(t).toISOString().slice(5, 16).replace('T', ' ').replace(/^(\d\d)-(\d\d)/, (_, m, d) => `${+d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`) + ' UTC';
const pct = (p) => (p < 0.001 ? 'under 0.1%' : p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`);
const outcome = (e, now) => {
  if (e.quakes.length) { const [t, m, km] = e.quakes[0]; return `→ M${m.toFixed(1)}, ${((t - e.time) / 86400e3).toFixed(1)} days later, ${km} km away${e.quakes.length > 1 ? ` (+${e.quakes.length - 1} more)` : ''}`; }
  if (e.pending) return `→ waiting (${Math.max(1, Math.round((e.time + MAGS.AFTER_H * H - now) / H))} h left)`;
  return '→ no quake';
};
const sizeText = (e) => (e.excess >= GLITCH_NT ? `+${Math.round(e.excess).toLocaleString()} nT, a data glitch` : `+${e.excess.toFixed(0)} nT`);

export class MagSpikesLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.group = L.layerGroup();
    this.shown = false;
    this.markers = new Map();
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    clearInterval(this.timer); this.timer = null;
    if (!on) { this.group.remove(); return; }
    this.group.addTo(this.map);
    this.update();
    this.timer = setInterval(() => this.update(), 60e3);   // the live readings, and the "waiting" times
  }

  async update() {
    const u = this.ui;
    if (!this.h.manifest?.magspikes) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; return; }
    try {
      if (!this.data) this.data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/magspikes.json.gz`)));
    } catch { u.status.textContent = "The magnetometer record couldn't be loaded right now."; return; }
    if (!this.shown) return;
    const d = this.data, now = Date.now(), normal = new Map(d.stations.map(s => [s.code, s.normal]));
    const done = d.events.filter(e => !e.pending), hit = done.filter(e => e.quakes.length).length;
    const chance = done.reduce((a, e) => a + (normal.get(e.code) || 0), 0);
    u.status.textContent = `Past ${d.settings.DAYS} days: ${d.events.length} spike${d.events.length === 1 ? '' : 's'}. ` +
      (done.length ? `${hit} of the ${done.length} with ${d.settings.AFTER_H} hours gone were followed by an M${d.settings.MIN_MAG}+ quake within ${d.settings.R_KM} km; chance alone would give about ${chance < 1 ? chance.toFixed(1) : Math.round(chance)}. A month is too few to judge (one quake can follow several spikes); the 15-year check below is the real answer.` : '');
    u.list.replaceChildren(...[...d.events].reverse().slice(0, 40).map(e => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'vu-item';
      b.innerHTML = `<strong>${escapeHtml(e.code)}</strong> <span class="vu-sub">${fmtTime(e.time)} · ${sizeText(e)}</span><span class="ms-out${e.quakes.length ? ' ms-hit' : ''}">${escapeHtml(outcome(e, now))}</span>`;
      b.addEventListener('click', () => this.open(e.code));
      return b;
    }));
    this.draw();
  }

  // each station's change over the past hour now, measured as the Anomaly Detector does (live feed)
  live() {
    const st = this.h.sm.magUsgs || [], ok = st.filter(s => s.series?.length);
    if (ok.length < 2) return new Map();
    const abs = ok.map(s => Math.abs(s.currentDelta)).sort((a, b) => a - b), med = abs[Math.floor(abs.length / 2)];
    return new Map(ok.map(s => [s.code, Math.abs(s.currentDelta) - med]));
  }

  draw() {
    const d = this.data, now = this.live(), kp = this.h.sm.telemetry?.kpIndex, quiet = !(kp >= MAGS.KP_MAX);
    this.group.clearLayers(); this.markers.clear();
    for (const s of d.stations) {
      const ev = d.events.filter(e => e.code === s.code), x = now.get(s.code), spiking = x >= MAGS.THRESHOLD_NT && quiet;
      const color = spiking ? '#f59e0b' : ev.length ? '#a78bfa' : '#94a3b8', lon = wrapLon(s.lon);
      L.circle([s.lat, lon], { radius: MAGS.R_KM * 1000, color, weight: 1, dashArray: '4 4', fillColor: color, fillOpacity: 0.06, interactive: false }).addTo(this.group);
      const m = L.marker([s.lat, lon], {
        title: s.name, riseOnHover: true, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'ms-icon', iconSize: [30, 20], iconAnchor: [15, 10], popupAnchor: [0, -10],
          html: `<span style="border-color:${color}">${escapeHtml(s.code)}${ev.length ? `<b>${ev.length}</b>` : ''}</span>` })
      }).bindPopup(() => this.card(s, ev, x, kp, spiking), { maxWidth: 320, minWidth: 240, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] });
      m.addTo(this.group);
      this.markers.set(s.code, m);
    }
  }

  open(code) {
    const m = this.markers.get(code); if (!m) return;
    this.map.setView(m.getLatLng(), Math.max(this.map.getZoom(), 5));
    m.openPopup();
  }

  card(s, ev, x, kp, spiking) {
    const d = this.data, done = ev.filter(e => !e.pending), hit = done.filter(e => e.quakes.length).length;
    const nowText = x === undefined ? 'No live reading right now.'
      : `Now: ${x >= 0 ? '+' : ''}${x.toFixed(1)} nT against the middle station over the past hour${spiking ? ' — a spike by the detector\'s rule' : kp >= MAGS.KP_MAX ? ` (Kp ${kp.toFixed(1)}: a geomagnetic storm, so spikes don't count)` : ''}.`;
    return `<div class="hist-card"><div class="hist-card-title">🧲 ${escapeHtml(s.name)} (${escapeHtml(s.code)})</div>
      <div class="hist-quake">${nowText}</div>
      <div class="hist-quake">Past ${d.settings.DAYS} days: ${ev.length} spike${ev.length === 1 ? '' : 's'}${done.length ? `, ${hit} of ${done.length} followed by an M${d.settings.MIN_MAG}+ quake within ${d.settings.R_KM} km within ${d.settings.AFTER_H} hours` : ''}.
      Here any ${d.settings.AFTER_H} hours bring one ${pct(s.normal)} of the time.</div>
      ${ev.slice(-5).reverse().map(e => `<div class="hist-sum">${fmtTime(e.time)} · ${sizeText(e)} ${escapeHtml(outcome(e, Date.now()))}</div>`).join('')}
      <div class="hist-sum hist-muted">USGS magnetic observatory. Over 2010-2025 its spikes were followed by quakes no more often than any other hours.</div></div>`;
  }
}
