// Research view "Seismic gaps": how long since an M7+ quake last reached each active place, from the daily file
// daily/<day>/gaps.json.gz (seismicGaps in js/analysis/seismic-gaps.js, which also says what the backtest found), plus
// USGS's M7+ quakes from the live feed newer than the file. Drawn on one canvas like Small vs large; click a place for
// its card. The colours run from recent to long ago without a warning colour: the test found long-quiet places no more
// likely to have the next big one.
import { gapGroup, reaches, kmBetween } from '../analysis/seismic-gaps.js';
import { fetchBytes } from './history-layer.js';
import { CanvasLayer } from './timelapse.js';

export const GAP_COLORS = ['#fde725', '#5ec962', '#21918c', '#3e64b5', '#8a8f98'];
const Y = 365.25 * 86400e3;
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const groupName = (g, o) => [`within ${o.EDGES[0]} years`, `${o.EDGES[0]}-${o.EDGES[1]} years before`, `${o.EDGES[1]}-${o.EDGES[2]} years before`, `${o.EDGES[2]}+ years before`, `not since ${o.FROM}`][g];

export class SeismicGapsLayer {
  constructor(history, ui) {
    this.h = history; this.map = history.map; this.ui = ui;
    this.layer = new CanvasLayer(() => this.draw(), 'gap-canvas');
    this.onClick = (e) => this.click(e);
    this.shown = false; this.timer = null;
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    clearInterval(this.timer); this.timer = null;
    if (!on) { this.layer.remove(); this.map.off('click', this.onClick); return; }
    this.layer.addTo(this.map);
    this.map.on('click', this.onClick);
    this.timer = setInterval(() => this.update(), 60e3);   // a new M7+ from the live feed shows within a minute
    this.update();
  }

  key(lat, lon) { return Math.floor(lat) * 360 + ((Math.floor(lon) % 360) + 360) % 360; }

  // USGS's M7+ quakes in the live feed newer than the file, no deeper than 70 km
  live(d) {
    const out = [];
    for (const q of this.h.sm.heatQuakes || []) {
      const mag = q.cats?.USGS ?? (q.source === 'USGS' ? q.mag : null);
      if (mag === null || Math.round(mag * 10) / 10 < d.settings.BIG || q.time <= d.built || (q.type && q.type !== 'earthquake')) continue;
      if ((Number.isFinite(q.depth) ? q.depth : 10) > d.settings.MAX_DEPTH) continue;
      out.push({ time: q.time, lat: q.lat, lon: q.lon, mag: Math.round(mag * 10) / 10, live: true });
    }
    return out.sort((a, b) => a.time - b.time);
  }

  async update() {
    const u = this.ui;
    if (!this.h.manifest?.gaps) { u.status.textContent = 'Not published yet: it appears after the next daily update of the historical data.'; return; }
    try {
      if (!this.data) this.data = JSON.parse(new TextDecoder().decode(await fetchBytes(`${this.h.base}daily/${this.h.manifest.day}/gaps.json.gz`)));
    } catch { u.status.textContent = "The seismic gap map couldn't be loaded right now."; return; }
    if (!this.shown) return;
    const d = this.data, o = d.settings, now = Date.now(), fresh = this.live(d);
    // each place: its last big quake (the file's, or a newer one from the live feed) and its group now
    this.places = d.cells.map(([lat, lon, mid, time, mag, qlat, qlon, n, topMag, topTime]) => {
      let last = time ? { time, mag, lat: qlat, lon: qlon } : null, top = time ? { mag: topMag, time: topTime } : null;
      for (const b of fresh) if (reaches(b, lat, lon, o)) { last = b; n++; if (!top || b.mag > top.mag) top = b; }
      return { lat, lon, mid, last, top, n, g: gapGroup(last, now, o) };
    });
    this.byKey = new Map(this.places.map(p => [this.key(p.lat, p.lon), p]));
    const count = [0, 0, 0, 0, 0]; for (const p of this.places) count[p.g]++;
    u.status.textContent = `${this.places.length.toLocaleString()} places where M5.5+ quakes happen. An M7+ last reached ${count[0]} of them in the past ${o.EDGES[0]} years, ` +
      `${count[3]} more than ${o.EDGES[2]} years ago, and ${count[4]} not since ${o.FROM}.` + (fresh.length ? ` Includes ${fresh.length} from today's live feed.` : '');
    this.draw();
  }

  draw() {
    const c = this.layer.c;
    if (!c || !this.places || !this.shown) return;
    const map = this.map, r = window.devicePixelRatio || 1, ctx = c.getContext('2d');
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const size = map.getSize(), b = map.getBounds(), west = b.getWest(), east = b.getEast();
    const px = 256 * 2 ** map.getZoom() / 360;
    c.style.filter = `blur(${Math.max(1, Math.min(30, px * 0.6)).toFixed(1)}px)`;
    c.style.opacity = '0.85';
    for (const p of this.places) {
      ctx.fillStyle = GAP_COLORS[p.g];
      for (let k = Math.ceil((west - p.lon - 1) / 360); p.lon + 360 * k <= east + 1; k++) {
        const p0 = map.latLngToContainerPoint([p.lat + 0.5, p.lon + 360 * k - 0.5]), p1 = map.latLngToContainerPoint([p.lat - 0.5, p.lon + 360 * k + 0.5]);
        if (p1.x < -50 || p0.x > size.x + 50 || p1.y < -50 || p0.y > size.y + 50) continue;
        const w = Math.max(5, p1.x - p0.x + 0.5), h = Math.max(5, p1.y - p0.y + 0.5);   // at least 5 px, so the belts show zoomed out
        ctx.fillRect((p0.x + p1.x - w) / 2, (p0.y + p1.y - h) / 2, w, h);
      }
    }
  }

  click(e) {
    if (!this.places || this.h.sm.tools?.rulerOn) return;
    if (e.originalEvent?.target?.closest?.('.leaflet-interactive, .leaflet-popup')) return;
    const lat = e.latlng.lat, lon = ((e.latlng.lng + 180) % 360 + 360) % 360 - 180, d = this.data, o = d.settings;
    const p = this.byKey.get(this.key(lat, lon));
    let html;
    if (!p) html = `<div class="hist-card"><div class="hist-card-title">Seismic gaps</div><div class="hist-quake">Not one of the places mapped: fewer than ${o.MIN_MID} quakes of M${o.MID}+ no deeper than ${o.MAX_DEPTH} km within ${o.PLACE_KM} km since ${o.MID_FROM}.</div>
        <div class="hist-sum hist-muted">Off the map doesn't mean safe: some faults are quiet for centuries between big quakes. Cascadia, off Oregon and Washington, last broke in an M9 in 1700, before any record here.</div></div>`;
    else {
      const ago = p.last ? (Date.now() - p.last.time) / Y : 0, km = p.last ? Math.round(kmBetween(p.lat, p.lon, p.last.lat, p.last.lon)) : 0;
      const head = p.last
        ? `<strong>Last M7+ to reach here: M${p.last.mag.toFixed(1)}</strong> on ${fmtDate(p.last.time)}${p.last.live ? ' (live feed)' : ''}, ${km < 30 ? 'right here' : `centred ${km} km away`}: ${ago < 1 ? 'less than a year' : `${Math.floor(ago)} year${Math.floor(ago) === 1 ? '' : 's'}`} ago. ${p.n} M7+ quake${p.n === 1 ? '' : 's'} reached here since ${o.FROM}${p.n > 1 ? `, the biggest M${p.top.mag.toFixed(1)} in ${new Date(p.top.time).getUTCFullYear()}` : ''}.`
        : `<strong>No M7+ has reached here since ${o.FROM}.</strong>`;
      const t = d.test, rows = t.groups.map((g, i) => `<li${i === p.g ? ' class="gap-this"' : ''}><i style="background:${GAP_COLORS[i]}"></i>last reached ${groupName(i, o)}: <b>${Math.round(100 * g.hit / Math.max(1, g.n))}%</b></li>`).join('');
      html = `<div class="hist-card"><div class="hist-card-title">Seismic gaps</div>
        <div class="hist-quake">${head} ${p.mid} quakes of M${o.MID}+ within ${o.PLACE_KM} km since ${o.MID_FROM}.</div>
        <div class="hist-trend">How often an M7+ reached a place in the next ${o.H} years, in the record from ${t.years[0]} to ${t.years[t.years.length - 1] + o.H}:<ul class="gap-rates">${rows}</ul></div>
        <div class="hist-sum hist-muted">Being quiet a long time didn't make a place more likely to be next. Places that have big quakes keep having them.</div></div>`;
    }
    L.popup({ maxWidth: 320, className: 'quake-popup hist-popup', autoPanPaddingTopLeft: [50, this.ui.panelBottom?.() || 75] }).setLatLng(e.latlng).setContent(html).openOn(this.map);
  }
}
