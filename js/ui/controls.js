import { setGuardianLinks } from '../info/guardian.js';
import { initLayerGroups } from './layer-groups.js';
export function initControls(map, onMagDetectChange) {
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const mapWrapper = document.querySelector('.map-wrapper');

  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      mapWrapper.requestFullscreen().catch(err => console.warn('Fullscreen blocked:', err));
    } else {
      document.exitFullscreen();
    }
  });

  document.addEventListener('fullscreenchange', () => {
    const isFull = Boolean(document.fullscreenElement);
    fullscreenBtn.textContent = isFull ? '✕' : '⛶';
    fullscreenBtn.title = isFull ? 'Exit fullscreen' : 'Fullscreen map';
    fullscreenBtn.setAttribute('aria-label', fullscreenBtn.title);
    map.map.invalidateSize({ animate: false });
    setTimeout(() => map.map.invalidateSize({ animate: false }), 250);
  });

  // The ruler and its clear button sit beside the distance scale (bottom right), in a map control so they line up with it
  const rulerTools = document.querySelector('.ruler-tools');
  if (rulerTools) {
    const RulerControl = L.Control.extend({ options: { position: 'bottomright' }, onAdd() { L.DomEvent.disableClickPropagation(rulerTools); return rulerTools; } });
    new RulerControl().addTo(map.map);
  }

  // Map tools (always visible, all off by default): heatmap, ruler, scale bar, clear
  const setPressed = (btn, on) => { btn.setAttribute('aria-pressed', String(on)); btn.classList.toggle('active', on); };
  const toolToggle = (id, fn) => {
    const btn = document.getElementById(id);
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      setPressed(btn, on);
      fn(on);
    });
    return btn;
  };
  // the Historical note's heat legend shows only while the heat map is on (css/map-controls.css)
  toolToggle('tool-heat', (on) => { map.setLayerVisibility('heat', on); document.querySelector('.map-wrapper')?.classList.toggle('heat-on', on); });
  const rulerBtn = toolToggle('tool-ruler', (on) => map.tools.setRuler(on));
  const clearBtn = document.getElementById('clear-tools-btn');
  clearBtn.addEventListener('click', () => map.tools.clearAll());
  map.tools.onChange = () => { clearBtn.hidden = !map.tools.isActive(); };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && rulerBtn.getAttribute('aria-pressed') === 'true') { setPressed(rulerBtn, false); map.tools.setRuler(false); }
  });

  // Map layers (quakes, tsunami, volcanoes, magnetics, sun): one button opens a panel with a switch per group and the individual switches
  initLayerGroups(map, { onMagDetectChange: (on) => onMagDetectChange && onMagDetectChange(on), setGuardian: setGuardianLinks });
}
