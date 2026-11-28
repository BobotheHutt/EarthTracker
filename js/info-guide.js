const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const INFO_TOPICS = {
  map: {
    title: "Unified Geophysical & Seismic Map",
    summary: "Overlays real-time earthquakes, P/S seismic wave rings, tectonic plate boundaries, live USGS ground magnetometers (nT), and Earth's day/night solar terminator onto a single canvas.",
    whyItMatters: "Lets you visually see whether magnetic perturbations or seismic swarms cluster along plate boundaries or on the sunlit ionospheric hemisphere.",
    wikiUrl: `${wikiBase}/Seismic_wave`
  },
  quakesLayer: {
    title: "USGS Earthquake Markers",
    summary: "Plots live earthquake epicenters (M2.5+) from the past 24 hours. Click any marker or list item to inspect its depth, felt reports, and tsunami status.",
    whyItMatters: "Provides the primary baseline of confirmed crustal ruptures worldwide.",
    wikiUrl: `${wikiBase}/United_States_Geological_Survey`
  },
  wavesLayer: {
    title: "P-Wave & S-Wave Propagation Rings",
    summary: "For earthquakes under 20 minutes old, draws expanding circles showing fast Primary (P) waves (~6 km/s, dashed blue) and slower Secondary (S) shear waves (~3.5 km/s, solid red).",
    whyItMatters: "Visualizes wave arrival timing relative to your reference station.",
    wikiUrl: `${wikiBase}/P-wave`
  },
  faultsLayer: {
    title: "Tectonic Plate Boundaries & Fault Lines",
    summary: "Overlays the PB2002 global tectonic plate boundary model, showing subduction zones, transform faults, and spreading ridges.",
    whyItMatters: "Over 90% of global earthquakes occur along these plate boundaries.",
    wikiUrl: `${wikiBase}/Plate_tectonics`
  },
  magMapLayer: {
    title: "Map Ground Magnetometers (USGS)",
    summary: "Plots live horizontal magnetic field variations (in nanoTeslas) directly at USGS geomagnetic observatories (Newport WA, Boulder CO, and College AK).",
    whyItMatters: "Shows regional magnetic field behavior right next to tectonic zones.",
    wikiUrl: `${wikiBase}/Magnetometer`
  },
  terminatorLayer: {
    title: "Day / Night Solar Terminator",
    summary: "Shades the night side of Earth in real time. The sunlit side receives direct solar X-ray and extreme ultraviolet radiation that ionizes the upper atmosphere.",
    whyItMatters: "Helps distinguish sunlit ionospheric disturbances from nighttime geomagnetic behavior.",
    wikiUrl: `${wikiBase}/Terminator_(solar)`
  },
  seismicRate: {
    title: "Global Seismic Rate & Peak Magnitude",
    summary: "Aggregates all M2.5+ earthquakes into 24 hourly buckets to show hourly event count and peak magnitude.",
    whyItMatters: "Reveals global aftershock cascades and seismic energy spikes.",
    wikiUrl: `${wikiBase}/Aftershock`
  },
  magnetometer: {
    title: "USGS Ground Magnetometer (nT)",
    summary: "Streams live horizontal magnetic field variations in nanoTeslas (nT) from the USGS Newport Geomagnetic Observatory in Washington.",
    whyItMatters: "Monitors local magnetic fluctuations alongside solar wind activity.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  },
  ionosphere: {
    title: "GOES Solar X-Ray & Ionospheric Index",
    summary: "Tracks real-time solar X-ray radiation from NOAA's GOES satellites.",
    whyItMatters: "High X-ray flux ionizes Earth's upper atmosphere and causes sudden ionospheric disturbances.",
    wikiUrl: `${wikiBase}/Ionosphere`
  },
  kpFilter: {
    title: "NOAA Planetary Kp Storm Filter",
    summary: "Uses the 0–9 Planetary K-index to detect geomagnetic storms caused by solar wind.",
    whyItMatters: "Automatically filters out solar-driven magnetic noise when Kp reaches 5 or higher.",
    wikiUrl: `${wikiBase}/K-index`
  },
  correlation: {
    title: "Geophysical Correlation Engine",
    summary: "Cross-references global seismic activity against geomagnetic and solar data in real time.",
    whyItMatters: "Separates true crustal or magnetic anomalies from solar storm interference.",
    wikiUrl: `${wikiBase}/Earthquake_prediction`
  },
  kp: {
    title: "NOAA Planetary Kp-Index",
    summary: "A 0–9 scale measuring global geomagnetic storm activity caused by solar wind.",
    whyItMatters: "Values of 5+ indicate a geomagnetic storm.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  xray: {
    title: "GOES Solar X-Ray Flux",
    summary: "Measures real-time X-ray output from the Sun in Watts per square meter (W/m²).",
    whyItMatters: "Sudden spikes indicate M-class or X-class solar flares.",
    wikiUrl: `${wikiBase}/Solar_flare`
  },
  seismicChart: {
    title: "Global Seismic Activity (24-Hour Rate & Peak)",
    summary: "Tracks hourly global earthquake counts and peak magnitudes over the past 24 hours.",
    whyItMatters: "Shows whether global seismic energy release is steady or spiking.",
    wikiUrl: `${wikiBase}/Moment_magnitude_scale`
  },
  emChart: {
    title: "Geomagnetic & Ionospheric Telemetry",
    summary: "Plots live magnetic field variations (nT) from USGS Newport alongside the GOES Solar Ionospheric Index.",
    whyItMatters: "Compares ground magnetic fluctuations directly against solar radiation.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  }
};

export function initInfoPopout() {
  const modal = document.getElementById('info-modal');
  const titleEl = document.getElementById('modal-title');
  const summaryEl = document.getElementById('modal-summary');
  const extraEl = document.getElementById('modal-extra');
  const whyEl = document.getElementById('modal-why');
  const whyBox = document.getElementById('modal-why-box');
  const linkEl = document.getElementById('modal-wiki-link');
  const closeBtn = document.getElementById('modal-close-btn');

  document.querySelectorAll('[data-info]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const key = btn.getAttribute('data-info');
      const topic = INFO_TOPICS[key];
      if (!topic) return;

      titleEl.textContent = topic.title;
      summaryEl.textContent = topic.summary;
      extraEl.innerHTML = '';
      whyBox.style.display = 'block';
      whyEl.textContent = topic.whyItMatters;
      linkEl.textContent = 'Read on Wikipedia ↗';
      linkEl.href = topic.wikiUrl;
      modal.classList.add('open');
    });
  });

  closeBtn.addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });
}

export function openEventInspector(eq) {
  const modal = document.getElementById('info-modal');
  const titleEl = document.getElementById('modal-title');
  const summaryEl = document.getElementById('modal-summary');
  const extraEl = document.getElementById('modal-extra');
  const whyBox = document.getElementById('modal-why-box');
  const linkEl = document.getElementById('modal-wiki-link');

  const utcStr = new Date(eq.time).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const minsAgo = Math.round(eq.ageSec / 60);

  titleEl.textContent = `M${eq.mag.toFixed(1)} Earthquake — ${eq.place}`;
  summaryEl.textContent = `Occurred ${minsAgo} minutes ago (${utcStr}) at a depth of ${eq.depth.toFixed(1)} km.`;
  whyBox.style.display = 'none';

  extraEl.innerHTML = `
    <div class="inspector-grid">
      <div class="inspector-cell"><span>Coordinates</span><strong>${eq.lat.toFixed(3)}°, ${eq.lon.toFixed(3)}°</strong></div>
      <div class="inspector-cell"><span>Distance from Station</span><strong>${Math.round(eq.distanceKm)} km</strong></div>
      <div class="inspector-cell"><span>P-Wave / S-Wave ETA</span><strong>${eq.pWaveEtaSec}s / ${eq.sWaveEtaSec}s</strong></div>
      <div class="inspector-cell"><span>Public Felt Reports</span><strong>${eq.felt} reports</strong></div>
      <div class="inspector-cell"><span>Tsunami Flag</span><strong>${eq.tsunami ? 'YES (Check NOAA)' : 'None'}</strong></div>
      <div class="inspector-cell"><span>PAGER Alert / Type</span><strong>${eq.alert.toUpperCase()} (${eq.magType})</strong></div>
    </div>
  `;

  linkEl.textContent = 'Open Full USGS Event Page ↗';
  linkEl.href = eq.url;
  modal.classList.add('open');
}
