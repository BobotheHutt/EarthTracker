const wikiBase = Array.of('https:/', 'en.wikipedia.org', 'wiki').join('/');

export const INFO_TOPICS = {
  map: {
    title: "Live Seismic, Tectonic Fault & P/S-Wave Map",
    summary: "Displays real-time earthquakes (Magnitude 2.5+) from the past 24 hours alongside global tectonic plate boundaries. For quakes under 20 minutes old, dashed blue circles show fast Primary (P) waves (~6 km/s) and solid red circles show slower, destructive Secondary (S) waves (~3.5 km/s).",
    whyItMatters: "Helps visualize whether seismic activity is clustered along major fault lines and estimates when seismic waves reach your reference location.",
    wikiUrl: `${wikiBase}/Seismic_wave`
  },
  correlation: {
    title: "Geophysical Correlation Engine",
    summary: "Cross-references global seismic activity against geomagnetic and solar data in real time. It separates true crustal or magnetic anomalies from interference caused by solar storms.",
    whyItMatters: "Single sensors often trigger false alarms from space weather. Combining multiple domains filters out solar noise automatically.",
    wikiUrl: `${wikiBase}/Earthquake_prediction`
  },
  kp: {
    title: "NOAA Planetary Kp-Index",
    summary: "A scale from 0 to 9 measuring global geomagnetic storm activity caused by solar wind hitting Earth's magnetic field. Values of 5 or higher indicate a geomagnetic storm.",
    whyItMatters: "When Kp is 5+, fluctuations on the magnetometer chart are caused by the Sun rather than underground tectonic stress.",
    wikiUrl: `${wikiBase}/K-index`
  },
  xray: {
    title: "GOES Solar X-Ray Flux",
    summary: "Measures real-time X-ray radiation from the Sun (in Watts per square meter) using NOAA's GOES satellites. Sudden spikes indicate solar flares (M-class or X-class).",
    whyItMatters: "Strong solar flares ionize Earth's upper atmosphere, creating radio blackouts and ionospheric disturbances that could otherwise look like earthquake precursors.",
    wikiUrl: `${wikiBase}/Solar_flare`
  },
  seismicChart: {
    title: "Global Seismic Activity (24-Hour Rate & Peak)",
    summary: "Tracks how many M2.5+ earthquakes occur worldwide each hour (blue bars) alongside the single strongest earthquake magnitude recorded during that hour (orange line).",
    whyItMatters: "Shows whether global seismic energy release is steady or spiking due to a major mainshock and aftershock sequence.",
    wikiUrl: `${wikiBase}/Richter_scale`
  },
  emChart: {
    title: "Geomagnetic & Ionospheric Telemetry",
    summary: "Plots live horizontal magnetic field variations in nanoTeslas (nT) from the USGS Newport Geomagnetic Observatory in Washington (yellow line) alongside the GOES Solar Ionospheric Index (red line).",
    whyItMatters: "Researchers monitor local magnetic field variations and upper-atmosphere electron changes for potential co-seismic or pre-seismic electromagnetic signals.",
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
