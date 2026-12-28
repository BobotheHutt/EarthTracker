import { escapeHtml, magColor, depthText } from '../util.js';
import { waveBands } from '../analysis/tsunami-amplitude.js';
import { guardianStatus } from '../info/guardian.js';
import { SEQ_TYPES, HOT_COLOR, normalText } from '../info/cluster-card.js';

export class EventListController {
  constructor(map) {
    this.map = map;
    this.allQuakes = new Array();
    this.sequences = new Array();
    this.hotZones = new Array();
    this.background = 'loading';   // the normal-rate file hot zones need: loading, ok or failed
    this.volcanoes = null;
    this.tsunami = null;
    this.selected = { sequences: 0, hot: 0 };
    this.minMag = 2.5; // M1.0-2.49 hidden by default; matches the active pill in index.html. 'sub' = only quakes below M1 (map only)
    this.sub = 'global';
    this.viewMode = 'global';   // what the list shows: the chosen quake sub-view, or volcanoes / tsunami
    this.sortMode = 'recent';
    this.bindToolbar();
  }

  bindToolbar() {
    const pick = (btn) => {
      document.querySelectorAll('.mag-pill[data-mag]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const v = btn.getAttribute('data-mag');
      this.minMag = v === 'sub' ? 'sub' : parseFloat(v);
      this.render();
    };
    document.querySelectorAll('.mag-pill[data-mag]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.getAttribute('data-mag') === 'sub' && this.minMag !== 'sub' && !subM1Confirmed()) {
          confirmSubM1(() => pick(btn));
          return;
        }
        pick(btn);
      });
    });

    document.querySelectorAll('[data-main]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-main]').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
        const m = btn.getAttribute('data-main');
        this.viewMode = m === 'quakes' ? this.sub : m;
        this.render();
      });
    });

    document.querySelectorAll('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.sub = this.viewMode = btn.getAttribute('data-view');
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

  updateVolcanoes(data) { this.volcanoes = data; if (this.viewMode === 'volcanoes') this.render(); }

  updateTsunami(summary) {
    this.tsunami = summary;
    const badge = document.getElementById('tsu-badge'), btn = badge?.closest('button');
    if (badge) {
      badge.hidden = !summary || summary.level === 'none';
      badge.className = 'tab-badge' + (summary?.level === 'alert' ? ' alert' : '');
      const alertText = summary?.officialWarning ? 'an official tsunami warning is in force' : 'something looks like a tsunami';
      if (btn) btn.setAttribute('aria-label', summary && summary.level !== 'none' ? `Tsunamis: ${summary.level === 'alert' ? alertText : 'worth a look'}` : 'Tsunamis');
      badge.title = summary?.level === 'alert' ? alertText[0].toUpperCase() + alertText.slice(1) : summary?.level === 'watch' ? 'A big quake, an unusual reading or an official advisory: worth a look' : '';
    }
    if (this.viewMode === 'tsunami') this.render();
  }

  itemsFor(mode) { return mode === 'sequences' ? this.sequences : mode === 'hot' ? this.hotZones : null; }

  updateData(quakes, sequences, hotZones, background) {
    this.allQuakes = quakes;
    this.sequences = sequences || [];
    this.hotZones = hotZones || [];
    if (background) this.background = background;
    this.render();
  }

  render() {
    // The map follows the chosen pill. The feed never lists quakes below M1: there are so many in the well-watched regions
    // that they would push every other quake off the list, so in "< M1" view the feed shows M1.0 and up.
    const subView = this.minMag === 'sub';
    const listMin = subView ? 1 : Math.max(1, this.minMag);
    this.map.updateQuakes(this.allQuakes.filter(q => (subView ? q.mag < 1 : q.mag >= this.minMag)), this.allQuakes);
    const mapNote = document.getElementById('sub-m1-note'); if (mapNote) mapNote.hidden = !subView;
    const filtered = this.allQuakes.filter(q => q.mag >= listMin);

    const listEl = document.getElementById('quake-list');
    listEl.innerHTML = '';
    const quakeSide = this.viewMode !== 'volcanoes' && this.viewMode !== 'tsunami';
    const subs = document.getElementById('quake-subtabs'); if (subs) subs.hidden = !quakeSide;

    if (this.viewMode === 'volcanoes') { this.renderVolcanoView(listEl); return; }
    if (this.viewMode === 'tsunami') { this.renderTsunamiView(listEl); return; }

    if (this.viewMode === 'sequences' || this.viewMode === 'hot') {
      this.renderClusterView(listEl, this.viewMode);
      return;
    }

    const sorted = Array.from(filtered).sort((a, b) =>
      this.sortMode === 'strongest' ? b.mag - a.mag : b.time - a.time
    );

    if (subView) listEl.appendChild(this.note('Tiny quakes (below M1) are shown on the map only. This list shows M1.0 and up.'));
    sorted.slice(0, 60).forEach(eq => listEl.appendChild(this.createQuakeRow(eq)));
  }

  // a clickable row: icon/title line, a grey detail line, flies the map there
  row(title, detail, onClick) {
    const li = document.createElement('li');
    li.className = 'quake-item'; li.tabIndex = 0; li.setAttribute('role', 'button');
    li.innerHTML = `${title}<div style="color:#94a3b8; font-size:0.8rem;">${detail}</div>`;
    const open = () => onClick();
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return li;
  }

  note(html, cls = '') {
    const li = document.createElement('li');
    li.className = cls ? `feed-head ${cls}` : 'feed-note';
    li.innerHTML = html;
    return li;
  }

  renderVolcanoView(listEl) {
    const d = this.volcanoes;
    if (!d) { listEl.appendChild(this.note('Loading volcanoes...')); return; }
    const rank = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3 };
    const startMs = (s) => { const t = Date.parse(String(s || '')); return Number.isFinite(t) ? t : null; };
    const span = (ms) => { const d = Math.max(0, Math.round((Date.now() - ms) / 86400000)); return d < 2 ? 'a day or less' : d < 60 ? `${d} days` : d < 730 ? `${Math.round(d / 30.4)} months` : `${(d / 365.25).toFixed(1).replace(/\.0$/, '')} years`; };
    const ago = (iso) => { const t = Date.parse(String(iso || '').includes('T') || /Z$/.test(String(iso)) ? iso : String(iso).replace(' ', 'T') + 'Z'); if (!Number.isFinite(t)) return null; const h = (Date.now() - t) / 3600000; return h < 1.5 ? 'less than an hour ago' : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
    const veiWord = (v) => v === 0 ? 'gentle, lava flows' : v === 1 ? 'small' : v === 2 ? 'moderate explosive' : v === 3 ? 'explosive' : v >= 4 ? 'very explosive' : '';
    const isEro = (v) => d.ongoing.some(o => Number(o.id) === Number(v.id));
    // most serious first: alert colour, then those actually erupting, then the newest alert notice
    const elevated = [...d.elevated].sort((a, b) => (rank[a.color] ?? 4) - (rank[b.color] ?? 4) || isEro(b) - isEro(a) || (Date.parse(b.sent) || 0) - (Date.parse(a.sent) || 0));
    const eIds = new Set(elevated.map(e => Number(e.id)));
    const erupting = d.ongoing.filter(o => !eIds.has(Number(o.id))).sort((a, b) => String(b.start).localeCompare(String(a.start)));
    const dotColor = { RED: '#ef4444', ORANGE: '#f97316', YELLOW: '#eab308', GREEN: '#22c55e' };
    if (!elevated.length && !erupting.length) { listEl.appendChild(this.note('No erupting or elevated volcanoes reported right now.')); return; }
    listEl.appendChild(this.note(`<strong>${elevated.length + erupting.length} volcanoes</strong> erupting or above their normal alert level. Click one to fly there.`));
    elevated.forEach(v => {
      const og = d.ongoing.find(o => Number(o.id) === Number(v.id)), st = og && startMs(og.start), upd = v.sent ? ago(v.sent) : null;
      listEl.appendChild(this.row(`<span style="color:${dotColor[v.color] || '#eab308'}">▲</span> <strong>${escapeHtml(v.name)}</strong> — ${escapeHtml(v.country || '')}`,
        `${escapeHtml(v.agency || 'USGS')}${/^level /i.test(v.level || '') ? ' ' : ' alert level '}${escapeHtml(v.level || v.color)} (${escapeHtml((v.color || '').toLowerCase())})${og ? ` · erupting${st ? ` for ${span(st)}` : ''}` : ''}${upd ? ` · notice updated ${upd}` : ''}`, () => this.map.focusLocation(v.lat, v.lon, 6)));
    });
    erupting.forEach(v => listEl.appendChild(this.row(`<span style="color:#fb923c">▲</span> <strong>${escapeHtml(v.name)}</strong> — ${escapeHtml(v.country || '')}`,
      `${startMs(v.start) ? `Erupting for ${span(startMs(v.start))} (since ${escapeHtml(v.start)})` : `Erupting since ${escapeHtml(v.start || 'unknown')}`}${v.vei !== null && v.vei !== undefined ? ` · <span title="Volcanic Explosivity Index, 0 to 8: the biggest explosion size this eruption has reached so far">VEI ${v.vei}${veiWord(v.vei) ? ` (${veiWord(v.vei)})` : ''}</span>` : ''} · Smithsonian`, () => this.map.focusLocation(v.lat, v.lon, 6))));
  }

  renderTsunamiView(listEl) {
    const s = this.tsunami;
    if (!s) { listEl.appendChild(this.note('Loading...')); return; }
    const fmtH = (cm) => (cm >= 100 ? `${(cm / 100).toFixed(1)} m` : `${Math.round(cm)} cm`);
    const range = (b) => `${fmtH(b.lo)} to ${fmtH(b.hi)}`;
    const age = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 90 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
    const where = (g) => escapeHtml(`${g.n}${g.cc ? ', ' + g.cc : ''}`);
    if (s.officialWarning) {
      listEl.appendChild(this.note('<strong>An official tsunami warning is in force.</strong> See the official messages below and follow the warning centre for your coast.', 'alert'));
    }
    if (s.level === 'none') {
      listEl.appendChild(this.note('<strong>Nothing to report.</strong> This tab lights up when a big shallow quake (M6.5+) happens, when a tsunami buoy or coastal tide gauge reads unusual, or when a warning centre issues a tsunami warning or advisory. Right now none has.'));
    } else if (s.officialWarning && !s.ownAlert) {
      // the official note above says it
    } else if (s.level === 'alert') {
      listEl.appendChild(this.note('<strong>Something looks like a tsunami.</strong> Buoys or tide gauges are reading tsunami-like waves. This is our own experimental check, not a warning: follow your national tsunami warning centre.', 'alert'));
    } else {
      listEl.appendChild(this.note('<strong>Worth a look.</strong> A big quake could have sent a tsunami, or a buoy or gauge reads unusual. Nothing is confirmed.', 'watch'));
    }
    this.renderOfficial(listEl, s.official || [], age);
    s.inPlay.forEach(q => {
      const b = waveBands(q.mag);
      listEl.appendChild(this.row(`<strong style="color:${magColor(q.mag)}">M${q.mag.toFixed(1)}</strong> — ${escapeHtml(q.place)}`,
        `${age(q.time)} · depth ${depthText(q.depth, 0)}<br>Rough guess for waves at coastal gauges, crest to trough (most gauges see the lower half of the range, some harbours more): within 1,000 km ${range(b.near)}, 1,000 to 4,000 km ${range(b.mid)}, farther ${range(b.far)}. Real heights vary a lot with the coast.${guardianStatus(q) ? `<br>🛰 ${escapeHtml(guardianStatus(q))}` : ''}`,
        () => this.map.focusQuake(q)));
    });
    if (s.red.length) {
      listEl.appendChild(this.note(`<strong>Tsunami-like waves at ${s.red.length} tide gauge${s.red.length > 1 ? 's' : ''}</strong> (matching a big quake's arrival time)`, 'alert'));
      s.red.slice(0, 10).forEach(g => listEl.appendChild(this.row(`<span style="color:#ef4444">●</span> <strong>${where(g)}</strong>`,
        `biggest swing about ${fmtH(g.ev?.h || 0)}${g.ev?.t ? ` · peaked ${age(g.ev.t)}` : ''}`, () => this.map.focusLocation(g.lat, g.lon, 8))));
      if (s.red.length > 10) listEl.appendChild(this.note(`and ${s.red.length - 10} more (see the Coastal Sea-Level Gauges layer)`));
    }
    if (s.buoyAlert.length || s.buoyWatch.length) {
      listEl.appendChild(this.note(`<strong>Tsunami buoys</strong>`, s.buoyAlert.length ? 'alert' : 'watch'));
      [...s.buoyAlert, ...s.buoyWatch].forEach(b => listEl.appendChild(this.row(`<span style="color:${b.level === 'alert' ? '#ef4444' : '#eab308'}">●</span> <strong>${escapeHtml(b.name || b.id)}</strong>`,
        (b.level === 'alert' ? 'reading a tsunami-sized change' : 'reading unusual, a big quake could explain it') + (b.t ? ` · last reading ${age(b.t)}` : ''), () => this.map.focusLocation(b.lat, b.lon, 6))));
    }
    if (s.yellow.length) {
      listEl.appendChild(this.note(`<strong>Unusual sea level at ${s.yellow.length} tide gauge${s.yellow.length > 1 ? 's' : ''}</strong> (no big quake explains it, so it could be a storm surge or a local effect)`, 'watch'));
      s.yellow.slice(0, 8).forEach(g => listEl.appendChild(this.row(`<span style="color:#eab308">●</span> <strong>${where(g)}</strong>`,
        `biggest swing about ${fmtH(g.ev?.h || 0)}${g.ev?.t ? ` · peaked ${age(g.ev.t)}` : ''}`, () => this.map.focusLocation(g.lat, g.lon, 8))));
      if (s.yellow.length > 8) listEl.appendChild(this.note(`and ${s.yellow.length - 8} more`));
    }
    if (s.gaugeAgeMin !== null && s.gaugeAgeMin > 90) listEl.appendChild(this.note(`The tide-gauge check last ran ${Math.round(s.gaugeAgeMin / 60)} h ago, so it may be out of date.`));
    listEl.appendChild(this.note('Our buoy and gauge checks are experimental and not a warning; gauge readings are raw and about an hour behind. Official messages come from NOAA (<a href="https://www.tsunami.gov/" target="_blank" rel="noopener noreferrer">tsunami.gov</a>), the Japan Meteorological Agency and Indonesia\'s BMKG. Follow the warning centre for your coast.'));
  }

  // Official messages from the warning centres, most serious first: what they said, about which quake, and a link to it
  renderOfficial(listEl, list, age) {
    if (!list.length) return;
    const COL = { 'major warning': '#ef4444', warning: '#ef4444', possible: '#ef4444', advisory: '#f97316', forecast: '#eab308', information: '#94a3b8', none: '#94a3b8', cancelled: '#94a3b8' };
    const serious = list.some(m => ['major warning', 'warning', 'possible', 'advisory'].includes(m.severity));
    listEl.appendChild(this.note('<strong>Official messages</strong> (last 24 hours, from the warning centres themselves)', serious ? (list.some(m => ['major warning', 'warning', 'possible'].includes(m.severity)) ? 'alert' : 'watch') : undefined));
    list.slice(0, 12).forEach(m => {
      const link = typeof m.url === 'string' && m.url.startsWith('https://') ? ` · <a href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">read it ↗</a>` : '';
      const quake = `${m.mag ? `M${Number(m.mag).toFixed(1)} ` : ''}${escapeHtml(m.place || '')}`;
      listEl.appendChild(this.row(`<span style="color:${COL[m.severity] || '#94a3b8'}">■</span> <strong>${escapeHtml(m.agency)}: ${escapeHtml(m.title)}</strong>`,
        `${quake}${quake ? ' · ' : ''}${age(m.time)}${m.note ? `<br>${escapeHtml(m.note)}` : ''}${link}`,
        Number.isFinite(m.lat) && Number.isFinite(m.lon) ? () => this.map.focusLocation(m.lat, m.lon, 5) : () => {}));
    });
    if (list.length > 12) listEl.appendChild(this.note(`and ${list.length - 12} more`));
  }

  renderClusterView(listEl, mode) {
    const items = this.itemsFor(mode);
    const isHot = mode === 'hot';
    if (items.length === 0) {
      listEl.innerHTML = `<li style="color:#94a3b8;">${!isHot ? 'No quake sequences in the last 24 hours (4 or more related quakes).'
        : this.background === 'loading' ? 'Loading what is normal for each place…'
        : this.background === 'failed' ? "Hot zones are unavailable right now: the file of normal rates didn't load."
        : 'No hot zones right now: nowhere is busier than its own normal.'}</li>`;
      return;
    }
    if (this.selected[mode] >= items.length) this.selected[mode] = 0;
    const active = items.at(this.selected[mode]);
    const nameOf = (c) => (isHot ? 'Hot zone' : (SEQ_TYPES[c.type] || SEQ_TYPES.swarm).name);
    const colorOf = (c) => (isHot ? HOT_COLOR : (SEQ_TYPES[c.type] || SEQ_TYPES.swarm).color);
    const detail = (c) => isHot
      ? `${c.k} quakes M${c.mc.toFixed(1)}+ in ${c.window === '3h' ? '3 h' : '24 h'}, normal ${normalText(c.expected)}, max M${c.maxMag.toFixed(1)}`
      : `${c.n} quakes${c.nBelowM1 ? ` (${c.nBelowM1} below M1)` : ''}, max M${c.maxMag.toFixed(1)}${c.active ? ', active' : ''}`;

    const header = document.createElement('li');
    header.style.cssText = 'background:#0f172a; padding:0.55rem; border-radius:6px; margin-bottom:0.4rem;';
    header.innerHTML = items.length > 1
      ? `<select id="cluster-selector" aria-label="${isHot ? 'Hot zones' : 'Sequences'}" style="width:100%; background:#1e293b; color:#f8fafc; border:1px solid #475569; border-radius:4px; padding:0.35rem; font-size:0.8rem;">
          ${items.map((c, i) => `<option value="${i}" ${i === this.selected[mode] ? 'selected' : ''}>${nameOf(c)} #${i + 1}: ${escapeHtml(c.region)} (${detail(c)})</option>`).join('')}
         </select>`
      : `<div style="font-size:0.78rem; color:${colorOf(active)}; font-weight:bold;">${isHot ? '🔥 ' : ''}${nameOf(active).toUpperCase()}: ${escapeHtml(active.region.toUpperCase())}</div>
         <div style="font-size:0.75rem; color:#94a3b8;">${detail(active)}</div>`;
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

    // the feed never lists quakes below M1; say how many there are instead
    const shown = active.events.filter(e => e.mag >= 1);
    const tiny = active.events.length - shown.length;
    shown.sort((a, b) => this.sortMode === 'strongest' ? b.mag - a.mag : b.time - a.time)
      .forEach(eq => listEl.appendChild(this.createQuakeRow(eq)));
    if (tiny) listEl.appendChild(this.note(`${shown.length ? 'Plus' : 'All'} ${tiny} quake${tiny > 1 ? 's' : ''} below M1, shown on the map only (choose '< M1' above the map).`));
  }

  createQuakeRow(eq) {
    const li = document.createElement('li');
    li.className = 'quake-item';
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    const minsAgo = Math.round(Math.max(0, Date.now() - eq.time) / 60000);
    li.innerHTML = `<strong style="color:${magColor(eq.mag)}">M${eq.mag.toFixed(1)}</strong> — ${escapeHtml(eq.place)}<div style="color:#94a3b8; font-size:0.8rem;">${minsAgo}m ago • Depth: ${depthText(eq.depth)}</div>`;
    const open = () => this.map.focusQuake(eq);
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return li;
  }
}

// "< M1" asks once per visit (until the tab is closed), because of how many tiny quakes it can draw.
const SUB_KEY = 'earthtracker.subm1';
let subM1Ok = false;
function subM1Confirmed() {
  if (subM1Ok) return true;
  try { return sessionStorage.getItem(SUB_KEY) === 'yes'; } catch { return false; }
}
function confirmSubM1(onYes) {
  const modal = document.getElementById('subm1-modal');
  if (!modal) { onYes(); return; }
  const yes = document.getElementById('subm1-yes');
  const close = (ok) => {
    modal.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    ['subm1-yes', 'subm1-no', 'subm1-close'].forEach(id => { const b = document.getElementById(id); if (b) b.onclick = null; });
    modal.onclick = null;
    if (ok) {
      subM1Ok = true;
      try { sessionStorage.setItem(SUB_KEY, 'yes'); } catch { /* storage blocked: we just ask again next time */ }
      onYes();
    }
  };
  const onKey = (e) => { if (e.key === 'Escape') close(false); };
  yes.onclick = () => close(true);
  document.getElementById('subm1-no').onclick = () => close(false);
  document.getElementById('subm1-close').onclick = () => close(false);
  modal.onclick = (e) => { if (e.target === modal) close(false); };
  document.addEventListener('keydown', onKey);
  modal.classList.add('open');
  yes.focus();
}
