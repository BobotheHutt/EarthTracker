// The map's modes. Top left, the switch: Live or History, each with its own size pills.
//   Live      today's quakes, with the magnitude pills (< M1, M1+ to M5+)
//   History   every USGS earthquake of M4+ since 1900 (js/map/history-layer.js) instead of today's quakes, with pills
//             for M4+ to M7+ (the record starts at M4)
// Top right, Research mode: the same record read in different ways, one view at a time, from a panel that takes the
// switch's place: tabs by subject, each view marked with how it held up when tested; ✕ or the button again goes back.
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
  const buttons = [...document.querySelectorAll('.mode-btn[data-mode], .research-mode-btn[data-mode]')];
  if (!buttons.length) return null;
  const layer = new HistoryLayer(seismicMap);
  const wrapper = document.querySelector('.map-wrapper');
  const histNote = document.getElementById('hist-note'), histText = document.getElementById('hist-note-text');
  const research = document.getElementById('research-note');
  let defaultText = histText?.textContent || '';
  let mode = 'live', want = 'live';

  const show = (m) => {
    mode = m;
    buttons.forEach(b => { const on = b.dataset.mode === m; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    wrapper?.classList.toggle('hist-on', m !== 'live');
    wrapper?.classList.toggle('mode-research', m === 'research');
    wrapper?.classList.toggle('mode-history', m === 'history');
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
  let before = 'live';   // where Research mode goes back to
  const leaveResearch = () => go(before === 'history' && layer.manifest ? 'history' : 'live');
  buttons.forEach(b => b.addEventListener('click', () => {
    const m = b.dataset.mode;
    if (m === mode) { if (m === 'research') leaveResearch(); return; }
    if (m === 'research') before = mode;
    if (m === 'live' || wasConfirmed()) go(m); else ask(() => go(m));
  }));

  // the History pills: M4+ to M7+ (the record starts at M4); the legend and the note follow
  const histPills = [...document.querySelectorAll('.mag-pill[data-hmag]')];
  const legendItems = [...(histNote?.querySelectorAll('.hist-legend > span:not(.hl-heat-item)') || [])];
  histPills.forEach(p => p.addEventListener('click', () => {
    const m = +p.dataset.hmag;
    histPills.forEach(x => { const on = x === p; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); });
    layer.setMinMag(m);
    legendItems.forEach((el, i) => { el.hidden = i + 4 < m; });
    defaultText = `Showing ${m === 4 ? 'all M4+' : `M${m}+`} quakes since 1900 from USGS data. Live quakes are hidden.`;
    if (histText && !histNote.classList.contains('hist-error')) histText.textContent = defaultText;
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
  // a Research view's card opening under the panel: move the map so the card shows below it, or fold the panel when the
  // map is too short for both (each card's own autoPan padding is set when it is made, before the panel's final size)
  seismicMap.map.on('popupopen', (e) => {
    if (mode !== 'research' || research.hidden || research.classList.contains('minimised')) return;
    requestAnimationFrame(() => {
      const el = e.popup.getElement(); if (!el) return;
      const p = el.getBoundingClientRect(), n = research.getBoundingClientRect(), m = seismicMap.map.getContainer().getBoundingClientRect();
      if (p.left > n.right || p.right < n.left || p.top > n.bottom || p.bottom < n.top) return;   // clear of the panel
      if (n.bottom - m.top + 12 + p.height > m.height - 30) { minimise(true); return; }
      seismicMap.map.panBy([0, -(n.bottom + 12 - p.top)]);
    });
  });

  // Research mode's panel: a menu of views in tabs by subject (Explore, Quake patterns, Volcanoes, Signals), each with a
  // mark for how it held up when tested (the legend under the list says what the marks mean); picking one shows that
  // view with "All views" to go back. A new view is one more item in its tab, a .research-body and a layer made below.
  const views = [...document.querySelectorAll('.research-view[data-rview]')];
  const tabs = [...research.querySelectorAll('.rs-tab')], lists = [...research.querySelectorAll('.rs-list')];
  const menu = research.querySelector('.research-menu'), back = research.querySelector('.rs-back');
  const title = { ic: research.querySelector('.rs-ic'), name: research.querySelector('.rs-name'), ev: research.querySelector('.rs-ev') };
  const researchView = () => views.find(v => v.classList.contains('active'))?.dataset.rview || null;
  const setTab = (k) => {
    tabs.forEach(t => { const on = t.dataset.tab === k; t.classList.toggle('active', on); t.setAttribute('aria-selected', String(on)); });
    lists.forEach(l => { l.hidden = l.dataset.tab !== k; });
  };
  const openMenu = (on) => {
    menu.hidden = !on;
    research.classList.toggle('menu-open', on);
    back.hidden = on || !researchView();
    const v = views.find(x => x.classList.contains('active'));
    if (on || !v) { title.ic.textContent = '🔬'; title.name.textContent = 'Research'; title.ev.hidden = true; }
    else {
      title.ic.textContent = v.querySelector('.rm-ic').textContent;
      title.name.textContent = v.querySelector('b').textContent;
      const ev = v.querySelector('.ev-ic');
      title.ev.className = ev.className + ' rs-ev'; title.ev.textContent = ev.textContent; title.ev.title = ev.title; title.ev.hidden = false;
    }
    if (on) { minimise(false); setTab((v || views[0]).closest('.rs-list').dataset.tab); }
  };
  const choose = (v, user = true) => {
    views.forEach(x => { const on = x === v; x.classList.toggle('active', on); x.setAttribute('aria-checked', String(on)); });
    document.querySelectorAll('.research-body[data-rview]').forEach(el => { el.hidden = researchView() !== el.dataset.rview; });
    try { sessionStorage.setItem('earthtracker.research', v.dataset.rview); } catch { /* fine */ }
    if (!user) return;
    openMenu(false);
    back.focus();
    show(mode);
  };
  views.forEach(v => v.addEventListener('click', () => choose(v)));
  tabs.forEach(t => t.addEventListener('click', () => setTab(t.dataset.tab)));
  research.querySelector('.rs-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = tabs.findIndex(t => t.classList.contains('active')), t = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    setTab(t.dataset.tab); t.focus(); e.preventDefault();
  });
  menu.addEventListener('keydown', (e) => {
    const list = lists.find(l => !l.hidden), items = list ? [...list.querySelectorAll('.research-view')] : [], i = items.indexOf(document.activeElement);
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) { items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); e.preventDefault(); }
    else if (e.key === 'Escape' && researchView()) { openMenu(false); e.preventDefault(); }
  });
  back.addEventListener('click', () => { openMenu(true); (views.find(v => v.classList.contains('active')) || views[0]).focus(); });
  research.querySelector('.rs-exit').addEventListener('click', () => leaveResearch());
  // the last view of this visit opens again; the first time, the menu
  let last = null; try { last = sessionStorage.getItem('earthtracker.research'); } catch { /* fine */ }
  const lastView = views.find(v => v.dataset.rview === last);
  if (lastView) { choose(lastView, false); openMenu(false); } else openMenu(true);

  if (new URLSearchParams(location.search).has('debug')) window.__history = layer;
  return layer;
}
