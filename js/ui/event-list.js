import { escapeHtml } from '../util.js';

export class EventListController {
  constructor(map, onInspectQuake) {
    this.map = map;
    this.onInspectQuake = onInspectQuake;
    this.allQuakes = new Array();
    this.swarms = new Array();
    this.selectedSwarmIdx = 0;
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
        if (this.viewMode === 'swarms' && this.swarms.length > 0) {
          const target = this.swarms.at(this.selectedSwarmIdx) || this.swarms.at(0);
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

  updateData(quakes, swarms) {
    this.allQuakes = quakes;
    this.swarms = swarms;
    this.render();
  }

  render() {
    const filtered = this.allQuakes.filter(q => q.mag >= this.minMag);
    this.map.updateQuakes(filtered);

    const listEl = document.getElementById('quake-list');
    listEl.innerHTML = '';

    if (this.viewMode === 'swarms') {
      this.renderSwarmView(listEl);
      return;
    }

    const sorted = Array.from(filtered).sort((a, b) =>
      this.sortMode === 'strongest' ? b.mag - a.mag : b.time - a.time
    );

    sorted.slice(0, 60).forEach(eq => listEl.appendChild(this.createQuakeRow(eq)));
  }

  renderSwarmView(listEl) {
    if (this.swarms.length === 0) {
      listEl.innerHTML = '<li style="color:#94a3b8;">No active micro-quake swarms detected (<3h).</li>';
      return;
    }
    if (this.selectedSwarmIdx >= this.swarms.length) this.selectedSwarmIdx = 0;
    const active = this.swarms.at(this.selectedSwarmIdx);

    const header = document.createElement('li');
    header.style.cssText = 'background:#0f172a; padding:0.55rem; border-radius:6px; margin-bottom:0.4rem;';
    header.innerHTML = this.swarms.length > 1
      ? `<select id="swarm-selector" style="width:100%; background:#1e293b; color:#f8fafc; border:1px solid #475569; border-radius:4px; padding:0.35rem; font-size:0.8rem;">
          ${this.swarms.map((sw, i) => `<option value="${i}" ${i === this.selectedSwarmIdx ? 'selected' : ''}>Swarm #${i + 1}: ${escapeHtml(sw.region)} (${sw.count} quakes, Max M${sw.maxMag.toFixed(1)})</option>`).join('')}
         </select>`
      : `<div style="font-size:0.78rem; color:#c084fc; font-weight:bold;">⚠️ SWARM: ${escapeHtml(active.region.toUpperCase())}</div>
         <div style="font-size:0.75rem; color:#94a3b8;">All ${active.count} events in cluster (Peak M${active.maxMag.toFixed(1)})</div>`;
    listEl.appendChild(header);

    const sel = document.getElementById('swarm-selector');
    if (sel) {
      sel.addEventListener('change', (e) => {
        this.selectedSwarmIdx = parseInt(e.target.value, 10);
        const chosen = this.swarms.at(this.selectedSwarmIdx);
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
    li.innerHTML = `<strong>M${eq.mag.toFixed(1)}</strong> — ${escapeHtml(eq.place)}<div style="color:#94a3b8; font-size:0.8rem;">${minsAgo}m ago • Depth: ${eq.depth.toFixed(1)} km</div>`;
    const open = () => {
      this.map.focusQuake(eq);
      this.onInspectQuake(eq);
    };
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return li;
  }
}
