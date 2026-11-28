export function initControls(map, charts, fusion) {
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
  bind('tog-faults', (on) => map.setLayerVisibility('faults', on));
  bind('tog-mag-map', (on) => map.setLayerVisibility('magnetometers', on));
  bind('tog-terminator', (on) => map.setLayerVisibility('terminator', on));
  bind('tog-seismic-rate', (on) => {
    fusion.setSensorEnabled('seismicRate', on);
    charts.setSeismicVisible(on);
  });
  bind('tog-mag', (on) => {
    fusion.setSensorEnabled('mag', on);
    charts.setMagVisible(on);
  });
  bind('tog-iono', (on) => {
    fusion.setSensorEnabled('iono', on);
    charts.setIonoVisible(on);
  });
  bind('tog-kp', (on) => fusion.setSensorEnabled('kp', on));
}
