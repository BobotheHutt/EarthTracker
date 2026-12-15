// The "Historical" pill above the map: turns the historical layer (js/map/history-layer.js) on and off, independently of
// the magnitude pills (history sits underneath whatever live quakes are chosen). Asks once per visit first, like "< M1",
// and shows a note with a legend on the map while it is on.
import { HistoryLayer } from '../map/history-layer.js';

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

export function initHistory(seismicMap) {
  const pill = document.getElementById('hist-pill'), note = document.getElementById('hist-note'), text = document.getElementById('hist-note-text');
  if (!pill) return null;
  const layer = new HistoryLayer(seismicMap);
  const defaultText = text?.textContent || '';
  const show = (on, msg) => {
    pill.classList.toggle('active', on);
    pill.setAttribute('aria-pressed', String(on));
    if (note) { note.hidden = !on && !msg; note.classList.toggle('hist-error', !!msg); }
    if (text) text.textContent = msg || defaultText;
    if (msg) setTimeout(() => { if (!layer.on && note) note.hidden = true; }, 6000);
  };
  const turnOn = async () => {
    show(true);
    pill.classList.add('loading');
    const err = await layer.enable();
    pill.classList.remove('loading');
    if (err) show(false, err);
  };
  pill.addEventListener('click', () => {
    if (layer.on) { layer.disable(); show(false); return; }
    if (wasConfirmed()) turnOn(); else ask(turnOn);
  });
  if (new URLSearchParams(location.search).has('debug')) window.__history = layer;
  return layer;
}
