// Desktop-only map resizing: a splitter between the map and the feed (width), a grip under the map (height)
// and a corner grip (both). The feed card stretches to the map's height, so it fits automatically.
// The chosen size is saved in this browser only (localStorage) and double-click resets it.
const KEY = 'earthtracker.mapsize';
const MIN_MAP_W = 420;
const MIN_FEED_W = 300;
const SPLITTER_W = 16;
const MIN_MAP_H = 360;
const MAX_MAP_H = 1600;
const DESKTOP = window.matchMedia('(min-width: 1101px)');

export function initResizer() {
  const hero = document.getElementById('hero');
  const card = document.getElementById('map-card');
  const wrapper = card.querySelector('.map-wrapper');
  const splitter = document.getElementById('splitter');
  const gripBottom = document.getElementById('grip-bottom');
  const gripCorner = document.getElementById('grip-corner');
  let size = load(); // { w: px | null, h: px | null }

  const maxW = () => Math.max(MIN_MAP_W, hero.clientWidth - MIN_FEED_W - SPLITTER_W);
  const clampW = (w) => Math.min(maxW(), Math.max(MIN_MAP_W, Math.round(w)));
  const clampH = (h) => Math.min(MAX_MAP_H, Math.max(MIN_MAP_H, Math.round(h)));

  function apply() {
    if (!DESKTOP.matches) { hero.style.removeProperty('--map-w'); hero.style.removeProperty('--map-h'); hero.classList.remove('has-map-height'); return; }
    if (size.w) hero.style.setProperty('--map-w', `${clampW(size.w)}px`); else hero.style.removeProperty('--map-w');
    if (size.h) { hero.style.setProperty('--map-h', `${clampH(size.h)}px`); hero.classList.add('has-map-height'); }
    else { hero.style.removeProperty('--map-h'); hero.classList.remove('has-map-height'); }
  }

  function reset() { size = { w: null, h: null }; save(size); apply(); }

  // Generic drag: calls onMove(dx, dy) relative to where the drag started
  function drag(el, onStart, onMove) {
    el.addEventListener('pointerdown', (e) => {
      if (!DESKTOP.matches || e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
      document.body.classList.add('resizing-map');
      const startX = e.clientX, startY = e.clientY;
      const start = onStart();
      const move = (ev) => { onMove(start, ev.clientX - startX, ev.clientY - startY); apply(); };
      const up = () => {
        el.classList.remove('dragging');
        document.body.classList.remove('resizing-map');
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        save(size);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
    el.addEventListener('dblclick', reset);
  }

  const widthStart = () => ({ w: card.getBoundingClientRect().width });
  const heightStart = () => ({ h: wrapper.getBoundingClientRect().height });
  const setW = (s, dx) => { size.w = clampW(s.w + dx); };
  const setH = (s, dy) => { size.h = clampH(s.h + dy); };

  drag(splitter, widthStart, (s, dx) => setW(s, dx));
  drag(gripBottom, heightStart, (s, dx, dy) => setH(s, dy));
  drag(gripCorner, () => ({ ...widthStart(), ...heightStart() }), (s, dx, dy) => { setW(s, dx); setH(s, dy); });

  // Keyboard: arrows nudge, Home/Enter reset
  const nudge = (el, fn) => el.addEventListener('keydown', (e) => {
    if (!DESKTOP.matches) return;
    const step = e.shiftKey ? 80 : 24;
    if (e.key === 'Home' || e.key === 'Enter') { e.preventDefault(); reset(); return; }
    const moved = fn(e.key, step);
    if (moved) { e.preventDefault(); apply(); save(size); }
  });
  nudge(splitter, (key, step) => {
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return false;
    size.w = clampW(widthStart().w + (key === 'ArrowRight' ? step : -step)); return true;
  });
  nudge(gripBottom, (key, step) => {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return false;
    size.h = clampH(heightStart().h + (key === 'ArrowDown' ? step : -step)); return true;
  });

  // Keep the saved size valid as the window changes
  if (typeof ResizeObserver === 'function') new ResizeObserver(apply).observe(hero);
  DESKTOP.addEventListener('change', apply);
  apply();
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === 'object') return { w: Number.isFinite(s.w) ? s.w : null, h: Number.isFinite(s.h) ? s.h : null };
  } catch { /* storage blocked or bad data */ }
  return { w: null, h: null };
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
