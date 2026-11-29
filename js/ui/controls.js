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
    fullscreenBtn.textContent = isFull ? '✕ Exit Fullscreen' : '⛶ Fullscreen';
    map.map.invalidateSize({ animate: false });
    setTimeout(() => map.map.invalidateSize({ animate: false }), 250);
  });

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', (e) => fn(e.target.checked));
  };

  bind('tog-quakes', (on) => map.setLayerVisibility('quakes', on));
  bind('tog-waves', (on) => map.setLayerVisibility('waves', on));
  bind('tog-swarms', (on) => map.setLayerVisibility('swarms', on));
  bind('tog-dart', (on) => map.setLayerVisibility('dart', on));
  bind('tog-faults', (on) => map.setLayerVisibility('faults', on));
  bind('tog-mag-map', (on) => map.setLayerVisibility('magnetometers', on));
  bind('tog-mag-detect', (on) => onMagDetectChange && onMagDetectChange(on));
  bind('tog-heat', (on) => map.setLayerVisibility('heat', on));
  bind('tog-terminator', (on) => map.setLayerVisibility('terminator', on));
}
