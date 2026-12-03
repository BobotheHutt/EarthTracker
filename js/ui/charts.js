import { fetchGsnDay, fetchEmDay } from '../feeds/baseline-feeds.js';

function solidLegendGenerator(chart) {
  const original = Chart.defaults.plugins.legend.labels.generateLabels(chart);
  original.forEach(item => {
    item.fillStyle = item.strokeStyle || item.fillStyle;
  });
  return original;
}

export class ObservatoryCharts {
  constructor() {
    this.irisChart = new Chart(document.getElementById('irisChart'), {
      type: 'line',
      data: {
        labels: new Array(120).fill(''),
        datasets: Array.of({
          label: 'GSN Ground Velocity (counts)',
          data: new Array(120).fill(0),
          borderColor: '#10b981',
          backgroundColor: '#10b981',
          borderWidth: 1.5,
          pointRadius: 0,
          tension: 0.1
        })
      },
      options: {
        responsive: true,
        animation: false,
        plugins: {
          legend: { labels: { color: '#94a3b8', boxWidth: 14, font: { size: 11 }, generateLabels: solidLegendGenerator } }
        },
        scales: {
          x: { display: false },
          y: { ticks: { color: '#10b981', font: { size: 10 } }, grid: { color: 'rgba(51, 65, 85, 0.4)' } }
        }
      }
    });

    this.seismicChart = new Chart(document.getElementById('seismicChart'), {
      type: 'bar',
      data: {
        labels: new Array(24).fill(''),
        datasets: Array.of(
          { label: 'M1.0+ Quakes / Hr', data: new Array(24).fill(0), backgroundColor: '#38bdf8', borderColor: '#38bdf8', borderRadius: 3, yAxisID: 'y', order: 2 },
          { label: 'Peak Mag', data: new Array(24).fill(null), type: 'line', borderColor: '#f59e0b', backgroundColor: '#f59e0b', yAxisID: 'y1', tension: 0.35, spanGaps: true, pointRadius: 3, order: 1 }
        )
      },
      options: {
        responsive: true,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#94a3b8', boxWidth: 14, font: { size: 11 }, generateLabels: solidLegendGenerator } }
        },
        scales: {
          x: { ticks: { color: '#64748b', maxTicksLimit: 8, font: { size: 10 } }, grid: { display: false } },
          y: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: '#38bdf8', precision: 0, font: { size: 10 } }, grid: { color: 'rgba(51, 65, 85, 0.4)' } },
          y1: { type: 'linear', position: 'right', min: 1, max: 8, grid: { drawOnChartArea: false }, ticks: { color: '#f59e0b', font: { size: 10 } } }
        }
      }
    });

    this.emChart = new Chart(document.getElementById('emChart'), {
      type: 'line',
      data: {
        labels: new Array(45).fill(''),
        datasets: Array.of(
          { label: 'USGS Mag H-Var (nT)', data: new Array(45).fill(0), borderColor: '#f59e0b', backgroundColor: '#f59e0b', yAxisID: 'y', tension: 0.3, pointRadius: 0, borderWidth: 2 },
          { label: 'GOES X-Ray Index', data: new Array(45).fill(0), borderColor: '#ef4444', backgroundColor: '#ef4444', yAxisID: 'y1', tension: 0.3, pointRadius: 0, borderWidth: 2 }
        )
      },
      options: {
        responsive: true,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#94a3b8', boxWidth: 14, font: { size: 11 }, generateLabels: solidLegendGenerator } }
        },
        scales: {
          x: { ticks: { color: '#64748b', maxTicksLimit: 6, font: { size: 10 } }, grid: { display: false } },
          y: { type: 'linear', position: 'left', ticks: { color: '#f59e0b', font: { size: 10 } }, grid: { color: 'rgba(51, 65, 85, 0.4)' } },
          y1: { type: 'linear', position: 'right', suggestedMin: -1, suggestedMax: 2, grid: { drawOnChartArea: false }, ticks: { color: '#ef4444', font: { size: 10 } } }
        }
      }
    });
  }

  // The 10-minute / 45-minute charts can switch to a 24-hour view, so you can see what is normal. Fetched only when asked for.
  bindRanges(getStation) {
    const sel = (id) => document.getElementById(id);
    const setup = (key, shortId, dayId, subId, shortSub, daySub, build, load) => {
      const group = document.querySelector(`.range-toggle[data-for="${key}"]`);
      if (!group) return;
      group.querySelectorAll('[data-range]').forEach(btn => btn.addEventListener('click', async () => {
        group.querySelectorAll('[data-range]').forEach(b => b.classList.toggle('active', b === btn));
        const day = btn.dataset.range === 'day', note = sel(key + '-note');
        sel(shortId).hidden = day; sel(dayId).hidden = !day; sel(subId).textContent = day ? daySub : shortSub;
        note.hidden = true;
        if (!day) return;
        try {
          note.hidden = false; note.textContent = 'Loading the last 24 hours...';
          const d = await load();
          if (!this[dayId]) this[dayId] = build();
          this[dayId].data.labels = d.labels;
          note.textContent = d.note || ''; note.hidden = !d.note;
          this.fill(dayId, d);
          sel(dayId).hidden = sel(shortId).hidden === false; // stay on whichever view is selected now
        } catch (e) { note.hidden = false; note.textContent = 'The 24-hour data is not available right now.'; }
      }));
    };
    setup('iris', 'irisChart', 'irisDayChart', 'iris-sub', 'Ground motion, last 10 minutes', 'Hourly loudness, last 24 hours',
      () => this.buildGsnDay(), async () => {
        const d = await fetchGsnDay(getStation());
        return { ...d, note: `Station ${d.station} (its slow channel). Each bar is one hour's average ground motion as a multiple of the day's median hour, so 1.0 is a normal hour. The last bar is the newest.` };
      });
    setup('em', 'emChart', 'emDayChart', 'em-sub', 'USGS magnetometer (nT) • GOES solar flux index', 'Last 24 hours, 10-minute averages',
      () => this.buildEmDay(), async () => ({ ...(await fetchEmDay()), note: 'Magnetic line is the change from the day\'s middle value (nT). Red is the X-ray flux on the same log scale as the short view.' }));
  }

  fill(id, d) {
    const ds = this[id].data.datasets;
    if (id === 'irisDayChart') { ds[0].data = d.rel; ds[0].backgroundColor = d.rel.map((v, i) => i === d.rel.length - 1 ? '#34d399' : v >= 3 ? '#f59e0b' : '#10b981'); }
    else { ds[0].data = d.mag; ds[1].data = d.xray; }
    this[id].update();
  }

  buildGsnDay() {
    return new Chart(document.getElementById('irisDayChart'), {
      type: 'bar',
      data: { labels: [], datasets: [{ label: 'Loudness vs a normal hour', data: [], backgroundColor: '#10b981', borderRadius: 2 }] },
      options: { responsive: true, animation: false,
        plugins: { legend: { labels: { color: '#94a3b8', boxWidth: 14, font: { size: 11 } } } },
        scales: { x: { ticks: { color: '#64748b', maxTicksLimit: 8, font: { size: 10 } }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: '#10b981', font: { size: 10 }, callback: v => v + 'x' }, grid: { color: 'rgba(51, 65, 85, 0.4)' } } } }
    });
  }

  buildEmDay() {
    return new Chart(document.getElementById('emDayChart'), {
      type: 'line',
      data: { labels: [], datasets: [
        { label: 'USGS Mag H change (nT)', data: [], borderColor: '#f59e0b', backgroundColor: '#f59e0b', yAxisID: 'y', tension: 0.3, pointRadius: 0, borderWidth: 2, spanGaps: true },
        { label: 'GOES X-Ray Index', data: [], borderColor: '#ef4444', backgroundColor: '#ef4444', yAxisID: 'y1', tension: 0.3, pointRadius: 0, borderWidth: 2, spanGaps: true } ] },
      options: { responsive: true, animation: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#94a3b8', boxWidth: 14, font: { size: 11 }, generateLabels: solidLegendGenerator } } },
        scales: { x: { ticks: { color: '#64748b', maxTicksLimit: 6, font: { size: 10 } }, grid: { display: false } },
          y: { type: 'linear', position: 'left', ticks: { color: '#f59e0b', font: { size: 10 } }, grid: { color: 'rgba(51, 65, 85, 0.4)' } },
          y1: { type: 'linear', position: 'right', suggestedMin: -1, suggestedMax: 2, grid: { drawOnChartArea: false }, ticks: { color: '#ef4444', font: { size: 10 } } } } }
    });
  }

  updateIRIS(samples, station) {
    if (!samples || samples.length === 0) return;
    this.irisChart.data.datasets.at(0).label = `GSN ${station || ''} BHZ velocity (counts, last 10 min)`;
    this.irisChart.data.labels = new Array(samples.length).fill('');
    this.irisChart.data.datasets.at(0).data = samples;
    this.irisChart.update();
  }

  updateSeismic(quakes) {
    const now = Date.now();
    const counts = new Array(24).fill(0);
    const peaks = new Array(24).fill(null);
    const labels = new Array(24).fill('');

    for (let i = 0; i < 24; i++) {
      const d = new Date(now - (23 - i) * 3600000);
      labels[i] = `${String(d.getUTCHours()).padStart(2, '0')}:00`;
    }

    quakes.forEach(eq => {
      const hrsAgo = Math.floor((now - eq.time) / 3600000);
      if (hrsAgo >= 0 && hrsAgo < 24) {
        const idx = 23 - hrsAgo;
        counts[idx]++;
        if (peaks[idx] === null || eq.mag > peaks[idx]) peaks[idx] = eq.mag;
      }
    });

    this.seismicChart.data.labels = labels;
    this.seismicChart.data.datasets.at(0).data = counts;
    this.seismicChart.data.datasets.at(1).data = peaks;
    this.seismicChart.update();
  }

  updateEM(normalizedMag, xraySeries) {
    const len = Math.max(normalizedMag.length, xraySeries.length);
    const labels = new Array(len).fill('');
    const now = Date.now();

    for (let i = 0; i < len; i++) {
      const d = new Date(now - (len - 1 - i) * 60000);
      labels[i] = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    }

    this.emChart.data.labels = labels;
    this.emChart.data.datasets.at(0).data = normalizedMag.slice(-len);
    this.emChart.data.datasets.at(1).data = xraySeries.slice(-len);
    this.emChart.update();
  }
}
