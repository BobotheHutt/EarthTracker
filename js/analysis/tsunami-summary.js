import { qualifies } from './tsunami-context.js';

// Everything "tsunami" in one place, for the Tsunamis tab of the feed and its alert badge.
//   alert = something looks like a tsunami: tide gauges confirmed tsunami-like waves matching a big quake's arrival, or a buoy is in alert
//   watch = a big shallow quake (M6.5+, last 36 h) is in play, or a buoy or gauge reads unusual
//   none  = nothing to report
export function summarize({ quakes = [], gauges = null, buoys = [], now = Date.now() }) {
  const inPlay = quakes.filter(q => qualifies(q, now)).sort((a, b) => b.time - a.time);
  const stations = gauges?.stations || [];
  const byWave = (a, b) => (b.ev?.h || 0) - (a.ev?.h || 0);
  const red = stations.filter(s => s.s === 't').sort(byWave);
  const yellow = stations.filter(s => s.s === 'u').sort(byWave);
  const buoyAlert = buoys.filter(b => b.level === 'alert');
  const buoyWatch = buoys.filter(b => b.level === 'watch');
  const level = red.length || buoyAlert.length ? 'alert' : inPlay.length || yellow.length || buoyWatch.length ? 'watch' : 'none';
  const gaugeAgeMin = gauges?.generated ? Math.round((now - gauges.generated) / 60000) : null;
  return { level, inPlay, red, yellow, buoyAlert, buoyWatch, gaugeAgeMin };
}
