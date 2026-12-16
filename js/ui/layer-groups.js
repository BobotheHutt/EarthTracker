// Map layers: one Layers button (top right) opens a panel with a section per kind of data (quakes, tsunami, volcanoes,
// magnetics, sun). Each section heading has a switch for the whole group and the individual switches (with the (i) help
// buttons) underneath. On phones the panel slides up from the bottom. A dot on the button means something differs
// from the usual layers, so you can tell without opening it.
//  - The group switch turns the whole group on or off. Turning a group off remembers what was on inside it; turning it back on restores that.
//  - Items marked `optional` (experimental or opt-in) never count toward the group's check and are never switched on by it.
// To add a kind of data, add an entry to GROUPS: items map to a map layer key, or to an `apply` function.
const KEY = 'et-layers-v1';

const ICONS = {
  quakes: '<path d="M2 12h4l2.2-6.5 3.2 13 3-9.5 1.8 3H22"/>',
  tsunami: '<path d="M2 9c2.3-3 4.7-3 7 0s4.7 3 7 0 4.7-3 6 0"/><path d="M2 15c2.3-3 4.7-3 7 0s4.7 3 7 0 4.7-3 6 0"/>',
  magnetics: '<path d="M5.5 4v8a6.5 6.5 0 0 0 13 0V4"/><path d="M5.5 8h4M14.5 8h4"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>',
  volcano: '<path d="M3 20.5l5.5-9h7l5.5 9z"/><path d="M12 3.5c-1.2 2-1.5 3-1.5 4.5M12 3.5c1.2 2 1.5 3 1.5 4.5"/>'
};

export const GROUPS = [
  { id: 'quakes', name: 'Quakes', icon: 'quakes', items: [
    { id: 'quakes', label: 'USGS Quake Markers', info: 'quakesLayer', on: true, layer: 'quakes' },
    { id: 'swarms', label: 'Sequences & Hot Zones', info: 'swarmsLayer', on: true, layer: 'swarms' },
    { id: 'waves', label: 'P & S Wave Rings', info: 'wavesLayer', on: true, layer: 'waves' },
    { id: 'faults', label: 'Tectonic Fault Lines', info: 'faultsLayer', on: true, layer: 'faults' }
  ] },
  { id: 'tsunami', name: 'Tsunami', icon: 'tsunami', items: [
    { id: 'dart', label: 'DART Seafloor Buoys', info: 'dartLayer', on: true, layer: 'dart' },
    { id: 'band', label: 'Tsunami Arrival Band (estimate)', info: 'tsunamiLayer', on: true, layer: 'tsunami' },
    { id: 'gauges', label: 'Coastal Sea-Level Gauges', info: 'gaugeLayer', on: false, optional: true, layer: 'gauges' },
    { id: 'guardian', label: 'NASA Ionosphere Check (GUARDIAN)', info: 'guardianLink', on: false, optional: true, apply: 'guardian' }
  ] },
  { id: 'volcanoes', name: 'Volcanoes', icon: 'volcano', items: [
    { id: 'volcanoes', label: 'Erupting & Elevated Volcanoes', info: 'volcanoLayer', on: true, layer: 'volcanoes' },
    { id: 'volcanoesAll', label: 'All Volcanoes (background)', info: 'volcanoAllLayer', on: false, optional: true, layer: 'volcanoesAll' }
  ] },
  { id: 'magnetics', name: 'Magnetics', icon: 'magnetics', items: [
    { id: 'magmap', label: 'Map Magnetometers', info: 'magMapLayer', on: false, layer: 'magnetometers' },
    { id: 'magdetect', label: 'Spike Detection (experimental)', info: 'magSpikeDetect', on: false, optional: true, volatile: true, apply: 'magdetect' }
  ] },
  { id: 'sun', name: 'Sun', icon: 'sun', items: [
    { id: 'terminator', label: 'Day/Night & Solar Peak', info: 'terminatorLayer', on: true, layer: 'terminator' }
  ] }
];

const svg = (name) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function save(state) {
  try {
    const out = {};
    for (const g of GROUPS) {
      out[g.id] = { on: state[g.id].on, items: Object.fromEntries(g.items.filter(i => !i.volatile).map(i => [i.id, state[g.id].items[i.id]])) };
    }
    localStorage.setItem(KEY, JSON.stringify(out));
  } catch { /* private window or blocked storage: it just won't be remembered */ }
}

export function initLayerGroups(map, { onMagDetectChange, setGuardian }) {
  const row = document.querySelector('.map-btn-row');
  const wrapper = document.querySelector('.map-wrapper');
  if (!row || !wrapper) return;
  const saved = load();
  const state = {};
  for (const g of GROUPS) {
    const s = saved[g.id] || {};
    state[g.id] = { on: s.on !== false, items: Object.fromEntries(g.items.map(i => [i.id, i.volatile || s.items?.[i.id] === undefined ? i.on : !!s.items[i.id]])) };
  }

  const applyItem = (g, item) => {
    const effective = state[g.id].on && state[g.id].items[item.id];
    if (item.layer) map.setLayerVisibility(item.layer, effective);
    else if (item.apply === 'guardian') setGuardian(effective);
    else if (item.apply === 'magdetect') onMagDetectChange(effective);
  };

  const chipState = (g) => {
    const st = state[g.id];
    if (!st.on) return 'off';
    const core = g.items.filter(i => !i.optional), on = core.filter(i => st.items[i.id]).length;
    const extra = g.items.some(i => i.optional && st.items[i.id]);
    if (on === 0) return extra ? 'mixed' : 'off';
    return on === core.length ? 'on' : 'mixed';
  };

  const els = {};
  // the Layers button, between the heat map and fullscreen buttons
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'layers-btn'; btn.className = 'settings-btn icon-btn layers-btn';
  btn.title = 'Map layers'; btn.setAttribute('aria-label', 'Map layers'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'layers-panel');
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 8 12 13l9.5-5z"/><path d="M2.5 12.5 12 17.5l9.5-5"/><path d="M2.5 16.5 12 21.5l9.5-5" opacity=".6"/></svg><span class="layers-dot" hidden></span>`;
  row.insertBefore(btn, document.getElementById('fullscreen-btn'));
  const dot = btn.querySelector('.layers-dot');
  const panel = document.createElement('div');
  panel.id = 'layers-panel'; panel.className = 'layers-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Map layers');
  panel.innerHTML = `<div class="lp-head"><span>Map layers</span><button type="button" class="lp-close" aria-label="Close">&times;</button></div><div class="lp-body"></div>`;
  wrapper.appendChild(panel);
  L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);
  const body = panel.querySelector('.lp-body');

  const differs = () => GROUPS.some(g => !state[g.id].on || g.items.some(i => !i.volatile && state[g.id].items[i.id] !== i.on));
  const refreshChip = (g) => {
    const e = els[g.id], cs = chipState(g);
    e.section.dataset.state = cs;
    e.group.checked = cs !== 'off';
    e.group.indeterminate = cs === 'mixed';
    g.items.forEach(i => { e.inputs[i.id].checked = state[g.id].items[i.id]; });
    dot.hidden = !differs();
    btn.title = dot.hidden ? 'Map layers' : 'Map layers (some are switched off or extra ones on)';
  };

  for (const g of GROUPS) {
    const section = document.createElement('section');
    section.className = 'lp-group';
    section.innerHTML = `
      <div class="lp-group-head">
        <span class="lg-icon">${svg(g.icon)}</span>
        <span class="lp-group-name">${g.name}</span>
        <label class="switch" title="Show or hide all ${g.name.toLowerCase()} layers"><input type="checkbox" class="toggle-input lp-group-switch" aria-label="All ${g.name.toLowerCase()} layers"><span class="slider"></span></label>
      </div>
      ${g.items.map(i => `<div class="toggle-item"><span>${i.label} <button type="button" class="info-btn" data-info="${i.info}">i</button></span><label class="switch"><input type="checkbox" class="toggle-input" data-item="${i.id}" aria-label="${i.label}"><span class="slider"></span></label></div>`).join('')}`;
    body.appendChild(section);
    els[g.id] = { section, group: section.querySelector('.lp-group-switch'),
      inputs: Object.fromEntries(g.items.map(i => [i.id, section.querySelector(`[data-item="${i.id}"]`)])) };

    els[g.id].group.addEventListener('change', () => {
      const st = state[g.id], cs = chipState(g);
      if (cs === 'off') {
        st.on = true;
        const core = g.items.filter(i => !i.optional);
        if (!core.some(i => st.items[i.id])) core.forEach(i => { st.items[i.id] = true; }); // nothing remembered: switch the core layers on
      } else st.on = false;
      g.items.forEach(i => applyItem(g, i)); refreshChip(g); save(state);
    });
    g.items.forEach(i => {
      els[g.id].inputs[i.id].addEventListener('change', (e) => {
        state[g.id].items[i.id] = e.target.checked;
        if (e.target.checked) state[g.id].on = true;                 // switching something on in an "off" group turns the group on
        g.items.forEach(x => applyItem(g, x)); refreshChip(g); save(state);
      });
    });
    refreshChip(g);
    g.items.forEach(i => applyItem(g, i));
  }

  const open = (on) => {
    panel.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    btn.classList.toggle('active', on);
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); open(panel.hidden); });
  panel.querySelector('.lp-close').addEventListener('click', () => open(false));
  // close on a click anywhere else (the map included) or Escape; not while a help card opened from the panel is up
  document.addEventListener('click', (e) => {
    if (panel.hidden || panel.contains(e.target) || btn.contains(e.target) || e.target.closest?.('.modal-backdrop')) return;
    open(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && !document.querySelector('.modal-backdrop.open')) open(false); });
}
