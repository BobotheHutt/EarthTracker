:root {
  --bg: #0f172a;
  --card: #1e293b;
  --text: #f8fafc;
  --muted: #94a3b8;
  --accent: #38bdf8;
  --ok: #10b981;
  --warn: #f59e0b;
}

body {
  margin: 0;
  font-family: system-ui, sans-serif;
  background: var(--bg);
  color: var(--text);
}

header {
  padding: 1rem 1.5rem;
  background: #020617;
  border-bottom: 1px solid #334155;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

h1 {
  margin: 0;
  font-size: 1.2rem;
  color: var(--accent);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 1rem;
  padding: 1rem;
}

.card {
  background: var(--card);
  border-radius: 8px;
  padding: 1rem;
  border: 1px solid #334155;
}

.card.full {
  grid-column: 1 / -1;
}

h2 {
  margin-top: 0;
  font-size: 0.95rem;
  color: var(--muted);
  text-transform: uppercase;
}

.map-wrapper {
  position: relative;
}

#map {
  height: 460px;
  width: 100%;
  border-radius: 6px;
}

/* Fullscreen Map Adjustments */
.map-wrapper:fullscreen {
  width: 100vw;
  height: 100vh;
  background: var(--bg);
}

.map-wrapper:fullscreen #map {
  height: 100vh;
  width: 100vw;
  border-radius: 0;
}

/* Top-Right Map Control Row */
.map-top-controls {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.map-btn-row {
  display: flex;
  gap: 0.5rem;
}

.settings-btn {
  background: rgba(15, 23, 42, 0.92);
  color: var(--text);
  border: 1px solid #475569;
  padding: 0.45rem 0.8rem;
  border-radius: 6px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}

.settings-btn:hover {
  border-color: var(--accent);
}

.settings-menu {
  display: none;
  margin-top: 0.4rem;
  background: rgba(15, 23, 42, 0.96);
  border: 1px solid #475569;
  border-radius: 8px;
  padding: 0.5rem;
  width: 265px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
}

.settings-menu.open {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

/* Bottom-Left Live Sync Badge on Map */
.map-live-badge {
  position: absolute;
  bottom: 24px;
  left: 12px;
  z-index: 1000;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid #475569;
  color: var(--text);
  padding: 0.4rem 0.75rem;
  border-radius: 6px;
  font-size: 0.8rem;
  font-family: monospace;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}

.live-dot {
  width: 8px;
  height: 8px;
  background-color: var(--ok);
  border-radius: 50%;
  display: inline-block;
  animation: pulse-dot 2s infinite;
}

@keyframes pulse-dot {
  0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
  70% { box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
  100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
}

/* Toggle Switches */
.toggle-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.35rem 0.5rem;
  border-radius: 4px;
  font-size: 0.82rem;
  cursor: pointer;
}

.toggle-item:hover {
  background: #1e293b;
}

.switch {
  position: relative;
  display: inline-block;
  width: 34px;
  height: 18px;
}

.toggle-input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background-color: #475569;
  transition: 0.2s;
  border-radius: 18px;
}

.slider:before {
  position: absolute;
  content: "";
  height: 12px;
  width: 12px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.2s;
  border-radius: 50%;
}

.toggle-input:checked + .slider {
  background-color: var(--accent);
}

.toggle-input:checked + .slider:before {
  transform: translateX(16px);
}

/* Status Rows & Lists */
.stat-row {
  display: flex;
  justify-content: space-between;
  padding: 0.5rem 0;
  border-bottom: 1px solid #334155;
  font-size: 0.9rem;
}

.badge {
  padding: 0.2rem 0.5rem;
  border-radius: 4px;
  font-weight: bold;
  font-size: 0.8rem;
}

.ok {
  background: #065f46;
  color: #6ee7b7;
}

.warn {
  background: #78350f;
  color: #fcd34d;
}

ul {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 200px;
  overflow-y: auto;
}

li {
  padding: 0.5rem 0;
  border-bottom: 1px solid #334155;
  font-size: 0.88rem;
}

/* Info Icon Buttons */
.info-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #334155;
  color: var(--accent);
  font-size: 0.75rem;
  font-weight: bold;
  cursor: pointer;
  border: 1px solid #475569;
  margin-left: 0.4rem;
  vertical-align: middle;
  padding: 0;
}

.info-btn:hover {
  background: var(--accent);
  color: #020617;
}

/* Popout Info Modal */
.modal-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(2, 6, 23, 0.78);
  z-index: 2000;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.modal-backdrop.open {
  display: flex;
}

.modal-box {
  background: var(--card);
  border: 1px solid #475569;
  border-radius: 10px;
  max-width: 480px;
  width: 100%;
  padding: 1.25rem 1.5rem;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.7);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 0.75rem;
}

.modal-header h3 {
  margin: 0;
  color: var(--accent);
  font-size: 1.05rem;
}

.modal-close {
  background: transparent;
  color: var(--muted);
  border: none;
  font-size: 1.3rem;
  cursor: pointer;
  padding: 0;
  line-height: 1;
}

.modal-close:hover {
  color: var(--text);
}

.modal-box p {
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--text);
  margin: 0.6rem 0;
}

.modal-why-box {
  background: #0f172a;
  border-left: 3px solid var(--ok);
  padding: 0.6rem 0.8rem;
  border-radius: 4px;
  font-size: 0.85rem;
  color: var(--muted);
  margin: 0.85rem 0 1.1rem 0;
}

.wiki-btn {
  display: inline-block;
  background: var(--accent);
  color: #020617;
  text-decoration: none;
  font-weight: bold;
  font-size: 0.85rem;
  padding: 0.5rem 0.9rem;
  border-radius: 6px;
}

.wiki-btn:hover {
  opacity: 0.9;
}
