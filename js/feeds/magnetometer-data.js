// Worldwide magnetometers: ~80 INTERMAGNET observatories, republished by a GitHub Action (tools/build-magnetometers.mjs) every
// 15 minutes because the British Geological Survey service does not allow other sites to read it from a browser.
const URL_ = 'https://raw.githubusercontent.com/BobotheHutt/EarthTracker/data-magnetometers/magnetometers.json';

export async function loadWorldMagnetometers() {
  const res = await fetch(URL_ + '?t=' + Math.floor(Date.now() / 300000), { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('magnetometers.json HTTP ' + res.status);
  const d = await res.json();
  return (d.stations || []).filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lon) && Number.isFinite(s.delta))
    .map(s => ({ ...s, currentDelta: s.delta, world: true, ageMs: Date.now() - Date.parse(s.latest) }));
}
