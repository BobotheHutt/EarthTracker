import { setGuardianLinks } from '../info/guardian.js';
export function initControls(map, onMagDetectChange) {
  const settingsBtn = document.getElementById('settings-toggle-btn');
  const settingsMenu = document.getElementById('settings-menu');

  settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    settingsMenu.classList.toggle('open');
  });

  document.addEventListener('click', (e) => {
    if (!settingsMenu.contains(e.target) && e.target !== settingsBtn) {
      settingsMenu.classList.remove('open');
    }
  });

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
    fullscreenBtn.innerHTML = isFull ? '✕ <span>Exit Fullscreen</span>' : '⛶ <span>Fullscreen</span>';
    map.map.invalidateSize({ animate: false });
    setTimeout(() => map.map.invalidateSize({ animate: false }), 250);
  });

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
  toolToggle('tool-heat', (on) => map.setLayerVisibility('heat', on));
  const rulerBtn = toolToggle('tool-ruler', (on) => map.tools.setRuler(on));
  const clearBtn = document.getElementById('clear-tools-btn');
  clearBtn.addEventListener('click', () => map.tools.clearAll());
  map.tools.onChange = () => { clearBtn.hidden = !map.tools.isActive(); };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && rulerBtn.getAttribute('aria-pressed') === 'true') { setPressed(rulerBtn, false); map.tools.setRuler(false); }
  });

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', (e) => fn(e.target.checked));
  };

  bind('tog-quakes', (on) => map.setLayerVisibility('quakes', on));
  bind('tog-waves', (on) => map.setLayerVisibility('waves', on));
  bind('tog-swarms', (on) => map.setLayerVisibility('swarms', on));
  bind('tog-guardian', (on) => setGuardianLinks(on));
  bind('tog-dart', (on) => map.setLayerVisibility('dart', on));
  bind('tog-tsunami', (on) => map.setLayerVisibility('tsunami', on));
  bind('tog-faults', (on) => map.setLayerVisibility('faults', on));
  bind('tog-mag-map', (on) => map.setLayerVisibility('magnetometers', on));
  bind('tog-mag-detect', (on) => onMagDetectChange && onMagDetectChange(on));
  bind('tog-terminator', (on) => map.setLayerVisibility('terminator', on));
}
