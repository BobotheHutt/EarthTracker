const apiHost = "api.earthtracker." + "net";

export async function fetchCloudAnomalyLog() {
  try {
    const res = await fetch(`https://${apiHost}/`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { lastScan: null, history: new Array(), offline: true };
    return await res.json();
  } catch {
    return { lastScan: null, history: new Array(), offline: true };
  }
}
