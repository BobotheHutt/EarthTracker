// The switch at the top left of the map: Live, History or Research.
//   Live      today's quakes, with the magnitude pills
//   History   every USGS earthquake of M4+ since 1900 (js/map/history-layer.js) instead of today's quakes
//   Research  the same record read in different ways, one view at a time, each with how well it has held up when tested
//             (the view alone: no dots and no Heat button, so nothing buries it): Building up, Time-lapse
// History and Research hide the live quakes, their wave rings and the sequence and hot-zone outlines (everything drawn
// with the class live-quake; css/map-controls.css) and the magnitude pills; the live feed keeps running underneath, so
// going back to Live is instant. Both ask once per visit before loading the record, like "< M1".
import { HistoryLayer } from '../map/history-layer.js';
import { Timelapse } from '../map/timelapse.js';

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

  // Research views: one at a time
  const views = [...document.querySelectorAll('.research-view[data-rview]')];
  const researchView = () => views.find(v => v.classList.contains('active'))?.dataset.rview || null;
  views.forEach(v => v.addEventListener('click', () => {
    const on = !v.classList.contains('active');
    views.forEach(x => { x.classList.toggle('active', on && x === v); x.setAttribute('aria-pressed', String(on && x === v)); });
    document.querySelectorAll('.research-body[data-rview]').forEach(el => { el.hidden = researchView() !== el.dataset.rview; });
    show(mode);
  }));

  if (new URLSearchParams(location.search).has('debug')) window.__history = layer;
  return layer;
}
