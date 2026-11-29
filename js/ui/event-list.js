import { escapeHtml, magColor } from '../util.js';

export class EventListController {
  constructor(map) {
    this.map = map;
    this.allQuakes = new Array();
    this.swarms = new Array();
    this.hotZones = new Array();
    this.selected = { swarms: 0, hot: 0 };
    this.minMag = 2.5; // M1.0-2.49 hidden by default; matches the active pill in index.html
    this.viewMode = 'global';
    this.sortMode = 'recent';
    this.bindToolbar();
  }

  bindToolbar() {
    document.querySelectorAll('.mag-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mag-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.minMag = parseFloat(btn.getAttribute('data-mag'));
        this.render();
      });
    });

    document.querySelectorAll('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.viewMode = btn.getAttribute('data-view');
        const items = this.itemsFor(this.viewMode);
        if (items && items.length > 0) {
          const target = items.at(this.selected[this.viewMode]) || items.at(0);
          this.map.focusLocation(target.lat, target.lon, 8);
        }
        this.render();
      });
    });

    document.querySelectorAll('[data-sort]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-sort]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.sortMode = btn.getAttribute('data-sort');
        this.render();
      });
    });
  }

  itemsFor(mode) { return mode === 'swarms' ? this.swarms : mode === 'hot' ? this.hotZones : null; }

  updateData(quakes, swarms, hotZones) {
    this.allQuakes = quakes;
    this.swarms = swarms;
    this.hotZones = hotZones;
    this.render();
  }

  render() {
    const filtered = this.allQuakes.filter(q => q.mag >= this.minMag);
    this.map.updateQuakes(filtered);

    const listEl = document.getElementById('quake-list');
    listEl.innerHTML = '';

    if (this.viewMode === 'swarms' || this.viewMode === 'hot') {
      this.renderClusterView(listEl, this.viewMode);
      return;
    }

    const sorted = Array.from(filtered).sort((a, b) =>
      this.sortMode === 'strongest' ? b.mag - a.mag : b.time - a.time
    );

    sorted.slice(0, 60).forEach(eq => listEl.appendChild(this.createQuakeRow(eq)));
  }

  renderClusterView(listEl, mode) {
    const items = this.itemsFor(mode);
    const isHot = mode === 'hot';
    const name = isHot ? 'Hot zone' : 'Swarm';
    if (items.length === 0) {
      listEl.innerHTML = isHot
        ? '<li style="color:#94a3b8;">No hot zones right now (4+ quakes within 25 km in the last 3 hours).</li>'
        : '<li style="color:#94a3b8;">No swarms in the last 24 hours (3+ M4.0+ quakes within 75 km).</li>';
      return;
    }
    if (this.selected[mode] >= items.length) this.selected[mode] = 0;
    const active = items.at(this.selected[mode]);
    const detail = (c) => isHot
      ? `${c.count} quakes, Max M${c.maxMag.toFixed(1)}`
      : `${c.count} M4+ quakes over ${Math.max(1, Math.round(c.spanHours))} h, Max M${c.maxMag.toFixed(1)}`;

    const header = document.createElement('li');
    header.style.cssText = 'background:#0f172a; padding:0.55rem; border-radius:6px; margin-bottom:0.4rem;';
    header.innerHTML = items.length > 1
      ? `<select id="cluster-selector" style="width:100%; background:#1e293b; color:#f8fafc; border:1px solid #475569; border-radius:4px; padding:0.35rem; font-size:0.8rem;">
          ${items.map((c, i) => `<option value="${i}" ${i === this.selected[mode] ? 'selected' : ''}>${name} #${i + 1}: ${escapeHtml(c.region)} (${detail(c)})</option>`).join('')}
         </select>`
      : `<div style="font-size:0.78rem; color:${isHot ? '#c084fc' : '#f472b6'}; font-weight:bold;">${isHot ? '🔥 HOT ZONE' : 'SWARM'}: ${escapeHtml(active.region.toUpperCase())}</div>
         <div style="font-size:0.75rem; color:#94a3b8;">All ${active.count} events in cluster (${detail(active)})</div>`;
    listEl.appendChild(header);

    const sel = document.getElementById('cluster-selector');
    if (sel) {
      sel.addEventListener('change', (e) => {
        this.selected[mode] = parseInt(e.target.value, 10);
        const chosen = items.at(this.selected[mode]);
        if (chosen) this.map.focusLocation(chosen.lat, chosen.lon, 8);
        this.render();
      });
    }

    const sortedEvents = Array.from(active.events).sort((a, b) =>
      this.sortMode === 'strongest' ? b.mag - a.mag : b.time - a.time
    );
    sortedEvents.forEach(eq => listEl.appendChild(this.createQuakeRow(eq)));
  }

  createQuakeRow(eq) {
    const li = document.createElement('li');
    li.className = 'quake-item';
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    const minsAgo = Math.round(Math.max(0, Date.now() - eq.time) / 60000);
    li.innerHTML = `<strong style="color:${magColor(eq.mag)}">M${eq.mag.toFixed(1)}</strong> — ${escapeHtml(eq.place)}<div style="color:#94a3b8; font-size:0.8rem;">${minsAgo}m ago • Depth: ${eq.depth.toFixed(1)} km</div>`;
    const open = () => this.map.focusQuake(eq);
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return li;
  }
}
