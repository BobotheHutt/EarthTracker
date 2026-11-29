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

// The site's magnitude colour scale (dots, feed numbers and quake cards all use it)
export function magColor(mag) {
  return mag >= 5.0 ? '#ef4444' : mag >= 4.0 ? '#f59e0b' : mag < 2.5 ? '#a855f7' : '#38bdf8';
}
