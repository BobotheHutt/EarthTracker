const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const INFO_TOPICS = {
  map: {
    title: "Live Seismic, Tectonic Fault & P/S-Wave Map",
    summary: "Displays real-time earthquakes (Magnitude 2.5+) from the past 24 hours alongside global tectonic plate boundaries and expanding seismic wave rings.",
    whyItMatters: "Helps visualize whether seismic activity is clustered along major fault lines and estimates when waves reach your reference coordinates.",
    wikiUrl: `${wikiBase}/Seismic_wave`
  },
  quakesLayer: {
    title: "USGS Earthquake Markers",
    summary: "Plots live earthquake epicenters reported by the U.S. Geological Survey over the past 24 hours. Circle size and color scale with magnitude (Blue: M2.5–3.9, Orange: M4.0–4.9, Red: M5.0+).",
    whyItMatters: "Provides the primary baseline of confirmed crustal ruptures worldwide.",
    wikiUrl: `${wikiBase}/United_States_Geological_Survey`
  },
  wavesLayer: {
    title: "P-Wave & S-Wave Propagation Rings",
    summary: "For earthquakes less than 20 minutes old, draws expanding circles showing where seismic waves are traveling right now. Dashed blue rings represent fast Primary (P) compressional waves (~6 km/s), and solid red rings represent slower, stronger Secondary (S) shear waves (~3.5 km/s).",
    whyItMatters: "Because P-waves arrive seconds to minutes before destructive S-waves, tracking the gap between them is the core principle behind earthquake early warning systems.",
    wikiUrl: `${wikiBase}/P-wave`
  },
  faultsLayer: {
    title: "Tectonic Plate Boundaries & Fault Lines",
    summary: "Overlays the PB2002 global tectonic plate boundary model, showing subduction zones, transform faults (like the San Andreas), and mid-ocean ridges.",
    whyItMatters: "Over 90% of global earthquakes occur along these plate boundaries where tectonic plates grind, collide, or pull apart.",
    wikiUrl: `${wikiBase}/Plate_tectonics`
  },
  seismicRate: {
    title: "Global Seismic Rate & Peak Magnitude",
    summary: "Aggregates all M2.5+ earthquakes into 24 hourly buckets to show both the hourly event count (blue bars) and the strongest single magnitude recorded each hour (orange line).",
    whyItMatters: "Reveals global seismic swarms and aftershock cascades following major earthquakes.",
    wikiUrl: `${wikiBase}/Aftershock`
  },
  magnetometer: {
    title: "USGS Ground Magnetometer (nT)",
    summary: "Streams live horizontal magnetic field variations in nanoTeslas (nT) from the USGS Newport Geomagnetic Observatory in Washington.",
    whyItMatters: "Researchers monitor ground magnetic fluctuations for ultra-low-frequency (ULF) electromagnetic signals sometimes associated with stressed rock or ionospheric coupling.",
    wikiUrl: `${wikiBase}/Magnetometer`
  },
  ionosphere: {
    title: "GOES Solar X-Ray & Ionospheric Index",
    summary: "Tracks real-time solar X-ray radiation from NOAA's GOES satellites. High X-ray flux ionizes Earth's upper atmosphere (the ionosphere), altering radio propagation and magnetic readings.",
    whyItMatters: "Essential for distinguishing space-driven ionospheric disturbances from potential ground-based tectonic signals.",
    wikiUrl: `${wikiBase}/Ionosphere`
  },
  kpFilter: {
    title: "NOAA Planetary Kp Storm Filter",
    summary: "Uses the 0–9 Planetary K-index to automatically detect geomagnetic storms caused by solar wind. When Kp reaches 5 or higher, the fusion engine flags magnetic spikes as solar interference.",
    whyItMatters: "Prevents solar storms from triggering false geophysical alerts on your magnetometer channel.",
    wikiUrl: `${wikiBase}/K-index`
  },
  correlation: {
    title: "Geophysical Correlation Engine",
    summary: "Cross-references global seismic activity against geomagnetic and solar data in real time to separate true crustal or magnetic anomalies from space weather.",
    whyItMatters: "Combining multiple independent sensor networks reduces single-sensor false positives.",
    wikiUrl: `${wikiBase}/Earthquake_prediction`
  },
  kp: {
    title: "NOAA Planetary Kp-Index",
    summary: "A scale from 0 to 9 measuring global geomagnetic storm activity caused by solar wind hitting Earth's magnetosphere.",
    whyItMatters: "Values of 5+ indicate a geomagnetic storm capable of inducing currents in the ground and skewing magnetometer readings.",
    wikiUrl: `${wikiBase}/Geomagnetic_storm`
  },
  xray: {
    title: "GOES Solar X-Ray Flux",
    summary: "Measures real-time X-ray output from the Sun in Watts per square meter (W/m²). Sudden spikes indicate M-class or X-class solar flares.",
    whyItMatters: "Solar flares cause immediate dayside ionospheric disturbances.",
    wikiUrl: `${wikiBase}/Solar_flare`
  },
  seismicChart: {
    title: "Global Seismic Activity (24-Hour Rate & Peak)",
    summary: "Tracks how many M2.5+ earthquakes occur worldwide each hour alongside the peak magnitude recorded during that hour.",
    whyItMatters: "Shows whether global seismic energy release is steady or spiking.",
    wikiUrl: `${wikiBase}/Moment_magnitude_scale`
  },
  emChart: {
    title: "Geomagnetic & Ionospheric Telemetry",
    summary: "Plots live horizontal magnetic field variations (nT) from the USGS Newport Observatory alongside the GOES Solar Ionospheric Index.",
    whyItMatters: "Allows direct visual comparison between ground magnetic behavior and solar radiation.",
    wikiUrl: `${wikiBase}/Earth%27s_magnetic_field`
  }
};

export function initInfoPopout() {
  const modal = document.getElementById('info-modal');
  const titleEl = document.getElementById('modal-title');
  const summaryEl = document.getElementById('modal-summary');
  const whyEl = document.getElementById('modal-why');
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
      whyEl.textContent = topic.whyItMatters;
      linkEl.href = topic.wikiUrl;
      modal.classList.add('open');
    });
  });

  closeBtn.addEventListener('click', () => modal.classList.remove('open'));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });
}
