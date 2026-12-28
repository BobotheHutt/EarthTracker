// Is a cache filled at `at` still fresh, for a period of `ms`? The page refreshes once a minute, and a cache that expires
// exactly `ms` after it was filled is usually still a few milliseconds short of that at the refresh where it should expire:
// "every 2 minutes" became every 3, "every 5" every 6, "every 15" every 16. Counting it as expired 15 seconds early keeps
// the intended period (a refresh can't come 15 seconds early, so nothing is fetched more often than intended).
export const REFRESH_SLACK_MS = 15e3;
export const isFresh = (at, ms) => Date.now() - at < ms - REFRESH_SLACK_MS;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fetchJson(url, timeoutMs = 15000) {
  return fetch(url, { signal: AbortSignal.timeout(timeoutMs) }).then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return r.json();
  });
}

export function timeAgo(ms) {
  const mins = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs} h ${mins % 60} min ago`;
  return `${Math.floor(hrs / 24)} days ago`;
}

// A depth as the agency gave it, in km below sea level: 0 and negative (above sea level) are real answers. null = none given.
// Every feed uses this, so a missing depth is never shown as a number. null still counts as shallow in `depth <= 100`.
export const depthKm = (v) => (v === null || v === undefined || String(v).trim() === '' || !Number.isFinite(+v) ? null : +v);
export function depthText(d, digits = 1) {
  if (!Number.isFinite(d)) return 'not given';
  const s = Math.abs(d).toFixed(digits);
  return d < 0 && +s > 0 ? `${s} km above sea level` : `${s} km`;
}

// The site's magnitude colour scale (dots, feed numbers and quake cards all use it)
export function magColor(mag) {
  return mag >= 5.0 ? '#ef4444' : mag >= 4.0 ? '#f59e0b' : mag < 2.5 ? '#a855f7' : '#38bdf8';
}
