// The switch at the top left of the map: Live, History or Research.
//   Live      today's quakes, with the magnitude pills
//   History   every USGS earthquake of M4+ since 1900 (js/map/history-layer.js) instead of today's quakes
//   Research  the same record read in different ways, one view at a time, each with how well it has held up when tested
//             (the view alone: no dots and no Heat button, so nothing buries it): Building up, Time-lapse, Cross-section
// History and Research hide the live quakes, their wave rings and the sequence and hot-zone outlines (everything drawn
// with the class live-quake; css/map-controls.css) and the magnitude pills; the live feed keeps running underneath, so
// going back to Live is instant. Both ask once per visit before loading the record, like "< M1".
import { HistoryLayer } from '../map/history-layer.js';
import { Timelapse } from '../map/timelapse.js';
import { CrossSection } from '../map/cross-section.js';
import { VolcanoUnrest } from '../map/volcano-unrest.js';
import { BValueLayer } from '../map/bvalue-layer.js';
import { SeismicGapsLayer } from '../map/seismic-gaps-layer.js';
import { AccelerationLayer } from '../map/acceleration-layer.js';
import { TidesLayer } from '../map/tides-layer.js';
import { EnergyLayer } from '../map/energy-layer.js';
import { MagSpikesLayer } from '../map/mag-spikes-layer.js';
import { AftershockLayer } from '../map/aftershock-layer.js';
import { UlfLayer } from '../map/ulf-layer.js';
import { AreaLayer } from '../map/area-layer.js';

const KEY = 'earthtracker.history';
let confirmed = false;
const wasConfirmed = () => { if (confirmed) return true; try { return sessionStorage.getItem(KEY) === 'yes'; } catch { return false; } };

function ask(onYes) {
  const modal = document.getElementById('hist-modal');
  if (!modal) { onYes(); return; }
  const yes = document.getElementById('hist-yes');
  const close = (ok) => {
    modal.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    ['hist-yes', 'hist-no', 'hist-close'].forEach(id => { const b = document.getElementById(id); if (b) b.onclick = null; });
    modal.onclick = null;
    if (ok) {
      confirmed = true;
      try { sessionStorage.setItem(KEY, 'yes'); } catch { /* storage blocked: ask again next time */ }
      onYes();
    }
  };
  const onKey = (e) => { if (e.key === 'Escape') close(false); };
  yes.onclick = () => close(true);
  document.getElementById('hist-no').onclick = () => close(false);
  document.getElementById('hist-close').onclick = () => close(false);
  modal.onclick = (e) => { if (e.target === modal) close(false); };
  document.addEventListener('keydown', onKey);
  modal.classList.add('open');
  yes.focus();
}

export function initMapMode(seismicMap) {
  const buttons = [...document.querySelectorAll('.mode-btn[data-mode]')];
  if (!buttons.length) return null;
  const layer = new HistoryLayer(seismicMap);
  const wrapper = document.querySelector('.map-wrapper');
  const histNote = document.getElementById('hist-note'), histText = document.getElementById('hist-note-text');
  const research = document.getElementById('research-note');
  const defaultText = histText?.textContent || '';
  let mode = 'live', want = 'live';

  const show = (m) => {
    mode = m;
    buttons.forEach(b => { const on = b.dataset.mode === m; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    wrapper?.classList.toggle('hist-on', m !== 'live');
    wrapper?.classList.toggle('mode-research', m === 'research');
    if (histNote) { histNote.hidden = m !== 'history'; histNote.classList.remove('hist-error'); }
    if (histText) histText.textContent = defaultText;
    if (research) research.hidden = m !== 'research';
    layer.setResearch(m === 'research');
    layer.setBuildingUp(m === 'research' && researchView() === 'building');
    timelapse()?.show(m === 'research' && researchView() === 'timelapse' && !!layer.manifest);
    crossSection()?.show(m === 'research' && researchView() === 'xsec' && !!layer.manifest);
    unrest()?.show(m === 'research' && researchView() === 'unrest' && !!layer.manifest);
    bvalue()?.show(m === 'research' && researchView() === 'bvalue' && !!layer.manifest);
    magSpikes()?.show(m === 'research' && researchView() === 'magnetic' && !!layer.manifest);
    gaps()?.show(m === 'research' && researchView() === 'gaps' && !!layer.manifest);
    accel()?.show(m === 'research' && researchView() === 'accel' && !!layer.manifest);
    tides()?.show(m === 'research' && researchView() === 'tides' && !!layer.manifest);
    energy()?.show(m === 'research' && researchView() === 'energy' && !!layer.manifest);
    aftershocks()?.show(m === 'research' && researchView() === 'oaf' && !!layer.manifest);
    ulf()?.show(m === 'research' && researchView() === 'ulf' && !!layer.manifest);
    area()?.show(m === 'research' && researchView() === 'area' && !!layer.manifest);
    // the views that use map clicks themselves keep the historical layer's cards out of the way (set here, after
    // every view has been shown or hidden, so the order they switch in doesn't matter)
    layer.clicksTaken = m === 'research' && ['bvalue', 'gaps', 'accel', 'tides', 'oaf'].includes(researchView()) && !!layer.manifest;
    // (Cross-section and Analyze an area take them only while a line or box is being drawn: js/map/draw-gesture.js)
  };
  const fail = (msg) => {
    show('live');
    if (histNote && histText) {
      histNote.hidden = false; histNote.classList.add('hist-error'); histText.textContent = msg;
      setTimeout(() => { if (mode === 'live') histNote.hidden = true; }, 6000);
    }
  };
  const go = async (m) => {
    want = m;
    if (m === 'live') { layer.disable(); show('live'); return; }
    const btn = buttons.find(b => b.dataset.mode === m);
    show(m);
    if (!layer.on) {
      btn?.classList.add('loading');
      const err = await layer.enable();
      btn?.classList.remove('loading');
      if (want !== m) { if (want === 'live') layer.disable(); return; }   // switched again while it loaded
      if (err) { fail(err); return; }
    }
    show(m);
  };
  buttons.forEach(b => b.addEventListener('click', () => {
    const m = b.dataset.mode;
    if (m === mode) return;
    if (m === 'live' || wasConfirmed()) go(m); else ask(() => go(m));
  }));

  // the time-lapse, made once the record has loaded
  let tl = null;
  const timelapse = () => {
    if (tl || !layer.manifest) return tl;
    const q = (c) => document.querySelector(`.research-body[data-rview="timelapse"] .${c}`);
    tl = new Timelapse(layer, { play: q('tl-play'), date: q('tl-date'), speed: q('tl-speed'), mag: q('tl-mag'), slider: q('tl-slider'), count: q('tl-count'), status: q('tl-status') });
    if (new URLSearchParams(location.search).has('debug')) window.__tl = tl;
    return tl;
  };

  // volcano unrest, likewise
  let vu = null;
  const unrest = () => {
    if (vu || !layer.manifest) return vu;
    const q = (c) => document.querySelector(`.research-body[data-rview="unrest"] .${c}`);
    vu = new VolcanoUnrest(layer, { status: q('vu-status'), list: q('vu-list'), onCard: () => {
      minimise(true);
      const mapTop = seismicMap.map.getContainer().getBoundingClientRect().top;
      return Math.max(75, research.getBoundingClientRect().bottom - mapTop + 12);
    } });
    if (new URLSearchParams(location.search).has('debug')) window.__vu = vu;
    return vu;
  };

  // the b-value map, likewise
  let bv = null;
  const bvalue = () => {
    if (bv || !layer.manifest) return bv;
    bv = new BValueLayer(layer, { status: document.querySelector('.research-body[data-rview="bvalue"] .bv-status'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__bv = bv;
    return bv;
  };

  // the seismic gaps, likewise
  let gp = null;
  const gaps = () => {
    if (gp || !layer.manifest) return gp;
    gp = new SeismicGapsLayer(layer, { status: document.querySelector('.research-body[data-rview="gaps"] .gap-status'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__gp = gp;
    return gp;
  };

  // the accelerating energy map, likewise
  let ac = null;
  const accel = () => {
    if (ac || !layer.manifest) return ac;
    ac = new AccelerationLayer(layer, { status: document.querySelector('.research-body[data-rview="accel"] .ac-status'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__ac = ac;
    return ac;
  };

  // the tides, likewise
  let td = null;
  const tides = () => {
    if (td || !layer.manifest) return td;
    const q = (c) => document.querySelector(`.research-body[data-rview="tides"] .${c}`);
    td = new TidesLayer(layer, { now: q('td-now-text'), charts: q('td-charts'), status: q('td-status'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__td = td;
    return td;
  };

  // energy over time, likewise
  let en = null;
  const energy = () => {
    if (en || !layer.manifest) return en;
    const q = (c) => document.querySelector(`.research-body[data-rview="energy"] .${c}`);
    en = new EnergyLayer(layer, { status: q('en-status'), canvas: q('en-chart'), scale: q('en-scale'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__en = en;
    return en;
  };

  // the official aftershock forecasts, likewise
  let oa = null;
  const aftershocks = () => {
    if (oa || !layer.manifest) return oa;
    const q = (c) => document.querySelector(`.research-body[data-rview="oaf"] .${c}`);
    oa = new AftershockLayer(layer, { status: q('oaf-status'), list: q('oaf-list'), charts: q('oaf-charts'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__oa = oa;
    return oa;
  };

  // the ULF signals, likewise
  let ul = null;
  const ulf = () => {
    if (ul || !layer.manifest) return ul;
    const q = (c) => document.querySelector(`.research-body[data-rview="ulf"] .${c}`);
    ul = new UlfLayer(layer, { status: q('ulf-status'), tabs: q('ulf-tabs'), chart: q('ulf-chart') });
    if (new URLSearchParams(location.search).has('debug')) window.__ul = ul;
    return ul;
  };

  // Analyze an area, likewise
  let ar = null;
  const area = () => {
    if (ar || !layer.manifest) return ar;
    const body = document.querySelector('.research-body[data-rview="area"]'), q = (c) => body.querySelector(`.${c}`);
    const y = new Date().getUTCFullYear();
    q('ar-from').value = String(y - 9); q('ar-to').value = String(y);
    ar = new AreaLayer(layer, { body, where: q('ar-where'), draw: q('ar-draw'), view: q('ar-view'), from: q('ar-from'), to: q('ar-to'), min: q('ar-min'),
      dmin: q('ar-dmin'), dmax: q('ar-dmax'), tabs: [...body.querySelectorAll('.ar-tab')], main: q('ar-main'), mainRow: q('ar-main-row'),
      wrap: q('ar-chart-wrap'), canvas: q('ar-chart'), table: q('ar-table'), status: q('ar-status'), csv: q('ar-csv'), geo: q('ar-geo') });
    if (new URLSearchParams(location.search).has('debug')) window.__ar = ar;
    return ar;
  };

  // the magnetic spikes, likewise
  let ms = null;
  const magSpikes = () => {
    if (ms || !layer.manifest) return ms;
    const q = (c) => document.querySelector(`.research-body[data-rview="magnetic"] .${c}`);
    ms = new MagSpikesLayer(layer, { status: q('ms-status'), list: q('ms-list'),
      panelBottom: () => Math.max(75, research.getBoundingClientRect().bottom - seismicMap.map.getContainer().getBoundingClientRect().top + 12) });
    if (new URLSearchParams(location.search).has('debug')) window.__ms = ms;
    return ms;
  };

  // the cross-section, likewise
  let xs = null;
  const crossSection = () => {
    if (xs || !layer.manifest) return xs;
    const q = (c) => document.querySelector(`.research-body[data-rview="xsec"] .${c}`);
    xs = new CrossSection(layer, { body: document.querySelector('.research-body[data-rview="xsec"]'), draw: q('xs-draw'), hint: q('xs-hint'), width: q('xs-width'), status: q('xs-status'), chart: q('xs-chart'), chartWrap: q('xs-chart-wrap'), pick: q('xs-pick'), onSlice: () => minimise(false),
      presets: [...document.querySelectorAll('.research-body[data-rview="xsec"] .xs-preset')] });
    if (new URLSearchParams(location.search).has('debug')) window.__xs = xs;
    return xs;
  };

  // the Research panel can be folded to its view buttons, so on a small map the line can be seen and clicked;
  // it opens again when a view is picked or a cross-section line is finished
  const minBtn = research.querySelector('.research-min');
  const minimise = (on) => {
    research.classList.toggle('minimised', on);
    minBtn.textContent = on ? '▾' : '▴';
    minBtn.setAttribute('aria-expanded', String(!on));
    minBtn.title = on ? 'Show the panel' : 'Hide the panel to see the map';
    minBtn.setAttribute('aria-label', on ? 'Show the panel' : 'Hide the panel');
    if (!on) xs?.drawChart();   // the chart canvas sizes itself when it is visible
  };
  minBtn.addEventListener('click', () => minimise(!research.classList.contains('minimised')));

  // Research views: one at a time, picked from a menu grouped by what each view is (facts, official forecasts, and the
  // tested ideas by how they did). The picker button shows the view in use; a new view only needs its item in the menu.
  const views = [...document.querySelectorAll('.research-view[data-rview]')];
  const researchView = () => views.find(v => v.classList.contains('active'))?.dataset.rview || null;
  const pick = research.querySelector('.research-pick'), menu = research.querySelector('.research-menu');
  const openMenu = (on) => {
    menu.hidden = !on;
    research.classList.toggle('menu-open', on);
    pick.setAttribute('aria-expanded', String(on));
    if (on) { minimise(false); (views.find(v => v.classList.contains('active')) || views[0]).focus(); }
  };
  const label = () => {
    const v = views.find(x => x.classList.contains('active')); if (!v) return;
    const badge = v.closest('.rm-group')?.querySelector('.ev-badge');
    pick.querySelector('.rp-ic').textContent = v.querySelector('.rm-ic').textContent;
    pick.querySelector('.rp-name').textContent = v.querySelector('b').textContent;
    const b = pick.querySelector('.rp-badge');
    b.className = `ev-badge rp-badge ${[...(badge?.classList || [])].find(c => c.startsWith('ev-') && c !== 'ev-badge') || ''}`;
    b.textContent = v.dataset.badge || badge?.textContent || '';   // a view's own verdict, when its group's name isn't one
  };
  const choose = (v, user = true) => {
    views.forEach(x => { const on = x === v; x.classList.toggle('active', on); x.setAttribute('aria-checked', String(on)); });
    document.querySelectorAll('.research-body[data-rview]').forEach(el => { el.hidden = researchView() !== el.dataset.rview; });
    label();
    if (!user) return;
    openMenu(false);
    pick.focus();
    show(mode);
  };
  views.forEach(v => v.addEventListener('click', () => choose(v)));
  pick.addEventListener('click', () => openMenu(menu.hidden));
  menu.addEventListener('keydown', (e) => {
    const i = views.indexOf(document.activeElement);
    if (e.key === 'Escape') { openMenu(false); pick.focus(); e.preventDefault(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { views[(i + (e.key === 'ArrowDown' ? 1 : views.length - 1)) % views.length].focus(); e.preventDefault(); }
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !research.querySelector('.research-head').contains(e.target) && !menu.contains(e.target)) openMenu(false); });
  choose(views.find(v => v.dataset.rview === 'building') || views[0], false);

  if (new URLSearchParams(location.search).has('debug')) window.__history = layer;
  return layer;
}
