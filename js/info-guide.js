const qs = new URL(import.meta.url).search;

const [{ MAP_TOPICS }, { SENSOR_TOPICS }, { openEventInspector }] = await Promise.all(Array.of(
  import(`./info/map-topics.js${qs}`),
  import(`./info/sensor-topics.js${qs}`),
  import(`./info/event-inspector.js${qs}`)
));

const ALL_TOPICS = { ...MAP_TOPICS, ...SENSOR_TOPICS };

export { openEventInspector };

export function initInfoPopout() {
  const modal = document.getElementById('info-modal');
  const titleEl = document.getElementById('modal-title');
  const summaryEl = document.getElementById('modal-summary');
  const extraEl = document.getElementById('modal-extra');
  const whyEl = document.getElementById('modal-why');
  const whyBox = document.getElementById('modal-why-box');
  const linkEl = document.getElementById('modal-wiki-link');
  const closeBtn = document.getElementById('modal-close-btn');

  document.querySelectorAll('[data-info]').forEach(btn => {
    btn.setAttribute('aria-label', 'More information');
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const key = btn.getAttribute('data-info');
      const topic = ALL_TOPICS[key];
      if (!topic) return;

      titleEl.textContent = topic.title;
      summaryEl.textContent = topic.summary;
      extraEl.innerHTML = '';
      whyBox.style.display = 'block';
      whyEl.textContent = topic.whyItMatters;
      linkEl.textContent = 'Read on Wikipedia ↗';
      linkEl.href = topic.wikiUrl;
      modal.classList.add('open');
    });
  });

  closeBtn.addEventListener('click', () => modal.classList.remove('open'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.classList.remove('open'); });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });
}
