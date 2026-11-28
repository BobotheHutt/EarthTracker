export class ObservatoryCharts {
  constructor() {
    this.seismicChart = new Chart(document.getElementById('seismicChart'), {
      type: 'bar',
      data: {
        labels: new Array(24).fill(''),
        datasets: Array.of(
          { label: 'Quakes / Hour', data: new Array(24).fill(0), backgroundColor: 'rgba(56, 189, 248, 0.6)', yAxisID: 'y' },
          { label: 'Peak Magnitude', data: new Array(24).fill(0), type: 'line', borderColor: '#f59e0b', yAxisID: 'y1', tension: 0.3, pointRadius: 2 }
        )
      },
      options: {
        animation: false,
        scales: {
          y: { type: 'linear', position: 'left', beginAtZero: true, ticks: { color: '#38bdf8', precision: 0 } },
          y1: { type: 'linear', position: 'right', min: 2, max: 8, grid: { drawOnChartArea: false }, ticks: { color: '#f59e0b' } }
        }
      }
    });

    this.emChart = new Chart(document.getElementById('emChart'), {
      type: 'line',
      data: {
        labels: new Array(40).fill(''),
        datasets: Array.of(
          { label: 'USGS Newport Mag H-Var (nT)', data: new Array(40).fill(0), borderColor: '#f59e0b', yAxisID: 'y', tension: 0.2, pointRadius: 0 },
          { label: 'GOES Ionospheric Index', data: new Array(40).fill(0), borderColor: '#ef4444', yAxisID: 'y1', tension: 0.2, pointRadius: 0 }
        )
      },
      options: {
        animation: false,
        scales: {
          y: { type: 'linear', position: 'left', ticks: { color: '#f59e0b' } },
          y1: { type: 'linear', position: 'right', min: -2, max: 3, grid: { drawOnChartArea: false }, ticks: { color: '#ef4444' } }
        }
      }
    });
  }

  updateSeismic(quakes) {
    const now = Date.now();
    const counts = new Array(24).fill(0);
    const peaks = new Array(24).fill(null);
    const labels = new Array(24).fill('');

    for (let i = 0; i < 24; i++) {
      labels[i] = `-${23 - i}h`;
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

  updateEM(normalizedMag, ionoIndex) {
    this.emChart.data.datasets.at(0).data = normalizedMag;
    this.emChart.data.datasets.at(1).data = new Array(normalizedMag.length).fill(ionoIndex);
    this.emChart.update();
  }

  setSeismicVisible(on) {
    this.seismicChart.setDatasetVisibility(0, on);
    this.seismicChart.setDatasetVisibility(1, on);
    this.seismicChart.update();
  }

  setMagVisible(on) {
    this.emChart.setDatasetVisibility(0, on);
    this.emChart.update();
  }

  setIonoVisible(on) {
    this.emChart.setDatasetVisibility(1, on);
    this.emChart.update();
  }
}
