// Map layer chips: one chip per kind of data (quakes, tsunami, magnetics, sun), each with an icon, a check box and a name.
//  - The check turns the whole group on or off. Turning a group off remembers what was on inside it; turning it back on restores that.
//  - The name opens a small panel with the individual switches (and the (i) help buttons).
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
  const root = document.getElementById('layer-chips');
  const wrapper = document.querySelector('.map-wrapper');
  if (!root) return;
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
  const refreshChip = (g) => {
    const e = els[g.id], cs = chipState(g);
    e.chip.dataset.state = cs;
    e.check.setAttribute('aria-checked', cs === 'on' ? 'true' : cs === 'mixed' ? 'mixed' : 'false');
    g.items.forEach(i => { e.inputs[i.id].checked = state[g.id].items[i.id]; });
  };

  for (const g of GROUPS) {
    const chip = document.createElement('div');
    chip.className = 'lg-chip';
    chip.innerHTML = `
      <span class="lg-icon">${svg(g.icon)}</span>
      <button type="button" class="lg-check" role="checkbox" aria-checked="true" title="Show or hide all ${g.name.toLowerCase()} layers"><span class="lg-mark"></span></button>
      <button type="button" class="lg-name" aria-expanded="false" aria-haspopup="true" title="Choose what is shown">${g.name}</button>
      <div class="lg-panel" role="group" aria-label="${g.name} layers" hidden>
        ${g.items.map(i => `<div class="toggle-item"><span>${i.label} <button type="button" class="info-btn" data-info="${i.info}">i</button></span><label class="switch"><input type="checkbox" class="toggle-input" data-item="${i.id}"><span class="slider"></span></label></div>`).join('')}
      </div>`;
    root.appendChild(chip);
    const panel = chip.querySelector('.lg-panel');
    els[g.id] = { chip, panel, check: chip.querySelector('.lg-check'), name: chip.querySelector('.lg-name'),
      inputs: Object.fromEntries(g.items.map(i => [i.id, chip.querySelector(`[data-item="${i.id}"]`)])) };

    els[g.id].check.addEventListener('click', () => {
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
    els[g.id].name.addEventListener('click', (e) => { e.stopPropagation(); toggle(g.id); });
    refreshChip(g);
    g.items.forEach(i => applyItem(g, i));
  }

  function closeAll(except) {
    for (const g of GROUPS) {
      if (g.id === except) continue;
      els[g.id].panel.hidden = true; els[g.id].name.setAttribute('aria-expanded', 'false'); els[g.id].chip.classList.remove('open');
    }
  }
  function toggle(id) {
    const e = els[id], open = e.panel.hidden;
    closeAll(open ? id : null);
    e.panel.hidden = !open; e.name.setAttribute('aria-expanded', String(open)); e.chip.classList.toggle('open', open);
    if (open) { // keep the panel inside the map
      e.panel.style.transform = '';
      const w = wrapper.getBoundingClientRect(), p = e.panel.getBoundingClientRect();
      if (p.left < w.left + 8) e.panel.style.transform = `translateX(${Math.round(w.left + 8 - p.left)}px)`;
    }
  }
  document.addEventListener('click', (e) => { if (!root.contains(e.target)) closeAll(null); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(null); });
}
