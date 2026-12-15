// Workers don't use the page's import map, so carry the version through by hand.
const V = new URL(import.meta.url).search;
const ready = Promise.all([import(`./regions.js${V}`), import(`../analysis/sequences.js${V}`), import(`../analysis/hot-zones.js${V}`), import(`../analysis/background.js${V}`)])
  .then(([r, s, h, b]) => {
    ({ TECTONIC_REGIONS, distanceKm, classifyRegion } = r);
    findSequences = s.findSequences; findHotZones = h.findHotZones; prepareBackgrounds = b.prepareBackgrounds;
  });
let TECTONIC_REGIONS, distanceKm, classifyRegion, findSequences, findHotZones, prepareBackgrounds;

// Two inputs fetched here, in the background thread, and kept between messages:
//   background: what is normal for each place, one per catalogue (built daily by a GitHub job), for the hot zones. Refreshed
//   every 6 hours. apis.background lists the files to try in order (the per-catalogue file, then the older USGS-only one).
//   context: M4.5+ quakes from the past week (USGS), so the aftershocks of a big quake from days ago are still recognised.
// Same 15-second margin as the page's caches (isFresh in util.js): checks come about once a minute.
const SLACK_MS = 15e3;
const bgState = { bg: null, status: 'loading', at: 0, busy: false };
const ctxState = { quakes: [], at: 0, busy: false };
let lastMessage = null;

function refreshInputs(apis) {
  const now = Date.now();
  if (apis?.background && !bgState.busy && now - bgState.at > (bgState.bg ? 6 * 3600e3 - SLACK_MS : bgState.status === 'failed' ? 30 * 60e3 - SLACK_MS : 0)) {
    bgState.busy = true;
    const urls = [].concat(apis.background);
    const load = (i) => fetch(urls[i], { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(json => { const bg = prepareBackgrounds(json); if (!bg) throw new Error('unknown format'); return bg; })
      .catch(err => (i + 1 < urls.length ? load(i + 1) : Promise.reject(err)));
    load(0)
      .then(bg => { bgState.bg = bg; bgState.status = 'ok'; })
      .catch(err => { console.warn('background rates unavailable', err); if (!bgState.bg) bgState.status = 'failed'; })
      .finally(() => { bgState.at = Date.now(); bgState.busy = false; rerun(); });
  }
  if (apis?.usgsContext && !ctxState.busy && now - ctxState.at > 15 * 60e3 - SLACK_MS) {
    ctxState.busy = true;
    fetch(apis.usgsContext).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(gj => {
        ctxState.quakes = (gj.features || []).filter(f => Number.isFinite(f.properties?.mag)).map(f => ({
          id: f.id, mag: f.properties.mag, place: f.properties.place, time: f.properties.time,
          lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2]
        }));
      })
      .catch(err => console.warn('M4.5+ week unavailable', err))
      .finally(() => { ctxState.at = Date.now(); ctxState.busy = false; rerun(); });
  }
}
function rerun() { if (lastMessage) handle(lastMessage); }

// Classic STA/LTA on a per-second amplitude envelope (latest ~10 min window from the main thread).
// The window is re-fetched each cycle, so nothing accumulates between messages.
// Named tectonic zone, or a ~15 degree grid cell for open ocean so unrelated oceanic events never combine.
function zoneOf(lat, lon) {
  const reg = classifyRegion(lat, lon);
  if (reg.id !== 'global') return reg;
  return { id: `global:${Math.round(lat / 15)}:${Math.round(lon / 15)}`, name: 'Open Ocean / Other' };
}

function computeStaLta(envelope, staLen = 10) {
  if (!envelope || envelope.length < staLen * 4) return 0;
  const lta = envelope.reduce((a, v) => a + v, 0) / envelope.length;
  const sta = envelope.slice(-staLen).reduce((a, v) => a + v, 0) / staLen;
  return sta / (lta + 1e-6);
}

const cleanRegionName = (place) => place.includes(' of ') ? place.split(' of ').pop() : place;

// Sequences are recomputed only when the quakes change (the linking is the slow part).
let seqMemo = { key: '', value: [] };
function sequencesFor(quakes, now) {
  let newest = 0; for (const q of quakes) if (q.time > newest) newest = q.time;
  const key = `${quakes.length}|${newest}|${ctxState.quakes.length}|${ctxState.at}|${Math.floor(now / 60e3)}`;
  if (key !== seqMemo.key) seqMemo = { key, value: findSequences(quakes, now, { context: ctxState.quakes }) };
  return seqMemo.value;
}

// What the page needs to draw and list them: a place name and the region they score in.
const biggest = (events) => events.reduce((a, e) => (e.mag > a.mag ? e : a), events[0]);
function finishSequence(s) {
  const place = (s.main.inWindow ? s.main.place : null) || biggest(s.events).place || '';
  return { ...s, place, region: cleanRegionName(place) || 'Unknown area', count: s.n };
}
function finishHotZone(z) {
  const place = biggest(z.events).place || '';
  return { ...z, place, region: cleanRegionName(place) || 'Unknown area', count: z.events.length, nBelowM1: z.events.filter(e => e.mag < 1).length };
}

self.onmessage = async (e) => {
  await ready;
  lastMessage = e.data;
  handle(e.data);
};

function handle(data) {
  const { quakes: allQuakes, irisEnvelope, irisStation, magStations, magDetectionEnabled, kpIndex, xrayFlux, solarWindSpeed, thresholds, apis } = data;
  refreshInputs(apis);
  const now = Date.now();
  // every magnitude, earthquakes only (USGS also lists quarry blasts and explosions), last 24 hours
  const quakes = allQuakes.filter(q => (!q.type || q.type === 'earthquake') && q.time > now - 86400e3 && q.time <= now + 60e3);

  const staLtaRatio = computeStaLta(irisEnvelope);
  const sequences = sequencesFor(quakes, now).map(finishSequence);
  const hotZones = bgState.bg ? findHotZones(quakes, now, bgState.bg).map(finishHotZone) : [];
  const solarActive = kpIndex >= thresholds.kpStormWarning || xrayFlux >= 1e-5 || solarWindSpeed >= thresholds.solarWindStorm;

  // Regional Coincidence Scoring: only sensors in the same zone combine, and each sensor
  // CLASS counts once per zone (so ten aftershocks or two M5.5s can't fake a "coincidence").
  //   waveform = GSN STA/LTA trigger, catalog = hot zones, swarms and major quakes, mag = magnetometer spike
  const zoneScores = new Map();
  const addZoneScore = (zone, cls, pts, label) => {
    const cur = zoneScores.get(zone.id) || { name: zone.name, byClass: new Map(), labels: new Array() };
    cur.byClass.set(cls, Math.max(cur.byClass.get(cls) || 0, pts));
    cur.labels.push(label);
    zoneScores.set(zone.id, cur);
  };

  if (staLtaRatio >= thresholds.staLtaTrigger && irisStation?.lat != null) {
    addZoneScore(zoneOf(irisStation.lat, irisStation.lon), 'waveform', 45, `GSN Waveform Trigger ${irisStation.name} (${staLtaRatio.toFixed(1)})`);
  }

  // Hot zone: busier than normal for that place. Active swarm or sizes rising: a sequence with no dominant quake that had 4+
  // quakes in the last 3 hours. Aftershocks score nothing on their own: they are expected after a big quake, which scores itself.
  hotZones.forEach(hz => addZoneScore(zoneOf(hz.lat, hz.lon), 'catalog', 35, `Hot zone: ${hz.region} (${hz.k} quakes in ${hz.window}${hz.source ? ` by ${hz.source}'s count` : ''}, about ${hz.expected < 0.1 ? 'none' : hz.expected.toFixed(1)} normal)`));
  sequences.filter(s => s.active && s.type !== 'aftershocks').forEach(s => addZoneScore(zoneOf(s.lat, s.lon), 'catalog', s.type === 'growing' ? 30 : 25,
    `${s.type === 'growing' ? 'Sizes rising' : 'Swarm'}: ${s.region} (${s.n} quakes, ${s.recent3h} in the last 3 h)`));

  quakes.filter(q => q.mag >= 5.5 && now - q.time < 7200e3).forEach(eq => {
    addZoneScore(zoneOf(eq.lat, eq.lon), 'catalog', 40, `M${eq.mag.toFixed(1)} Major Quake`);
  });

  if (magDetectionEnabled && !solarActive && magStations && magStations.length >= 2) {
    const sorted = magStations.map(s => Math.abs(s.currentDelta)).sort((a, b) => a - b);
    const median = sorted.at(Math.floor(sorted.length / 2));
    magStations.forEach(st => {
      const diff = Math.abs(st.currentDelta) - median;
      if (diff >= 12) addZoneScore(zoneOf(st.lat, st.lon), 'mag', 35, `Mag Spike ${st.code} (+${diff.toFixed(1)} nT)`);
    });
  }

  let peakScore = 0;
  let peakClasses = 0;
  let peakZoneName = '';
  const allDetections = new Array();

  zoneScores.forEach((val) => {
    val.labels.forEach(l => allDetections.push(l));
    const score = Array.from(val.byClass.values()).reduce((a, v) => a + v, 0);
    if (score > peakScore) {
      peakScore = score;
      peakClasses = val.byClass.size;
      peakZoneName = val.name;
    }
  });

  if (solarActive) allDetections.push('Solar Storm/Flare (EM Filtered)');

  let status = 'NOMINAL — WORKER STREAMING';
  let level = 'ok';
  if (peakScore >= 65 && peakClasses >= 2) {
    status = `REGIONAL COINCIDENCE: ${peakZoneName.toUpperCase()}`;
    level = 'warn';
  } else if (peakScore >= 35) {
    status = 'ELEVATED REGIONAL ACTIVITY';
    level = 'warn';
  }

  self.postMessage({ status, level, score: peakScore, detections: allDetections, sequences, hotZones, background: bgState.status, staLtaRatio });
}
