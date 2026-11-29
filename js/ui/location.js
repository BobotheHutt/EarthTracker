import { PLACES, offsetMinutes, formatOffset } from './places.js';

// "Home" location: chosen from the quick-pick list, a US ZIP code, or the device location.
// Saved only in this browser (localStorage). Nothing is sent anywhere: ZIP lookups use a table shipped with the site.
const KEY = 'earthtracker.home';

export function getHome() {
  try {
    const h = JSON.parse(localStorage.getItem(KEY));
    if (h && Number.isFinite(h.lat) && Number.isFinite(h.lon) && typeof h.name === 'string') return h;
  } catch { /* storage blocked or bad data */ }
  return null;
}

function saveHome(h) { try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* ignore */ } }
function clearSavedHome() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

let zipTable = null;
async function lookupZip(zip) {
  if (!zipTable) {
    const res = await fetch('data/us-zip.txt');
    if (!res.ok) throw new Error('ZIP table unavailable');
    zipTable = new Map();
    for (const line of (await res.text()).split('\n')) {
      const [z, lat, lon] = line.split(' ');
      if (z) zipTable.set(z, [parseFloat(lat), parseFloat(lon)]);
    }
  }
  return zipTable.get(zip) || null;
}

export function initLocation(seismicMap) {
  const modal = document.getElementById('loc-modal');
  const btn = document.getElementById('loc-btn');
  const label = document.getElementById('loc-label');
  const select = document.getElementById('loc-select');
  const zipInput = document.getElementById('loc-zip');
  const msg = document.getElementById('loc-msg');
  const clearBtn = document.getElementById('loc-clear');

  const say = (text, bad = false) => { msg.textContent = text; msg.className = bad ? 'loc-msg bad' : 'loc-msg'; };
  const close = () => modal.classList.remove('open');

  function applyHome(home, animate) {
    seismicMap.showHome(home);
    label.textContent = home ? home.name.split(',')[0] : 'Set location';
    clearBtn.hidden = !home;
    if (home) seismicMap.goHome(home, animate);
  }

  function choose(home) {
    saveHome(home);
    applyHome(home, true);
    close();
  }

  // Quick-pick list, grouped by current UTC offset (west to east)
  const groups = new Map();
  PLACES.forEach((p, i) => {
    const off = offsetMinutes(p.tz);
    const key = off === null ? 'zz' : String(off).padStart(6, '0');
    if (!groups.has(key)) groups.set(key, { off, items: [] });
    groups.get(key).items.push(i);
  });
  select.innerHTML = '<option value="">Pick a place…</option>';
  [...groups.entries()].sort((a, b) => (a[1].off ?? 9999) - (b[1].off ?? 9999)).forEach(([, g]) => {
    const og = document.createElement('optgroup');
    og.label = g.off === null ? 'Other' : formatOffset(g.off);
    g.items.forEach(i => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = PLACES[i].name;
      og.appendChild(o);
    });
    select.appendChild(og);
  });
  select.addEventListener('change', () => {
    const p = PLACES[parseInt(select.value, 10)];
    if (p) choose({ name: p.name, lat: p.lat, lon: p.lon, zoom: p.zoom });
    select.value = '';
  });

  // US ZIP code (looked up in the table shipped with the site; nothing leaves your device)
  async function goZip() {
    const zip = zipInput.value.trim();
    if (!/^\d{5}$/.test(zip)) { say('Enter a 5-digit US ZIP code.', true); return; }
    say('Looking up…');
    try {
      const hit = await lookupZip(zip);
      if (!hit) { say(`ZIP ${zip} not found.`, true); return; }
      choose({ name: `ZIP ${zip}`, lat: hit[0], lon: hit[1], zoom: 7 });
      zipInput.value = '';
      say('');
    } catch { say('ZIP lookup is unavailable right now.', true); }
  }
  document.getElementById('loc-zip-go').addEventListener('click', goZip);
  zipInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') goZip(); });

  // Device location (the browser asks permission; the position stays on this device)
  document.getElementById('loc-geo').addEventListener('click', () => {
    if (!navigator.geolocation) { say('This browser has no location support.', true); return; }
    say('Waiting for permission…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Rounded to ~1 km: plenty for a quake map
        choose({ name: 'My location', lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100, zoom: 7 });
        say('');
      },
      () => say('Location permission was denied or unavailable.', true),
      { timeout: 10000, maximumAge: 600000 }
    );
  });

  clearBtn.addEventListener('click', () => { clearSavedHome(); applyHome(null); say('Saved location cleared.'); });

  btn.addEventListener('click', () => { say(''); modal.classList.add('open'); });
  document.getElementById('loc-close').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  const home = getHome();
  applyHome(home, false);
}
