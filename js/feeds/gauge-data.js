// Coastal sea-level gauges: ~1,000 tide gauges from the IOC Sea Level Station Monitoring Facility, checked for tsunami-like waves
// by a GitHub Action (tools/build-gauges.mjs) every 15 minutes. The page reads the one small file the Action publishes.
const URL_ = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-gauges/gauges.json';

export async function loadGauges() {
  const res = await fetch(URL_ + '?t=' + Math.floor(Date.now() / 300000), { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('gauges.json HTTP ' + res.status);
  const d = await res.json();
  if (!Array.isArray(d.stations)) throw new Error('gauges.json has no stations');
  return { generated: d.generated, guardian: d.guardian || {}, quakes: d.quakes || [], stations: d.stations.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lon)) };
}
