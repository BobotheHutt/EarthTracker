import { MAP_TOPICS } from './info/map-topics.js';
import { SENSOR_TOPICS } from './info/sensor-topics.js';

const ALL_TOPICS = { ...MAP_TOPICS, ...SENSOR_TOPICS };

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
      summaryEl.textContent = topic.what;
      extraEl.textContent = '';
      if (topic.limits) {
        const note = document.createElement('p');
        note.className = 'modal-limit';
        const label = document.createElement('strong');
        label.textContent = 'Keep in mind: ';
        note.append(label, topic.limits);
        extraEl.appendChild(note);
      }
      whyBox.style.display = 'block';
      whyEl.textContent = '';
      whyEl.classList.toggle('as-text', !Array.isArray(topic.read));
      if (Array.isArray(topic.read)) {
        const list = document.createElement('ul');
        list.className = 'modal-list';
        topic.read.forEach(line => { const li = document.createElement('li'); li.textContent = line; list.appendChild(li); });
        whyEl.appendChild(list);
      } else {
        whyEl.textContent = topic.read;
      }
      if (topic.wikiUrl) {
        linkEl.style.display = '';
        linkEl.textContent = 'Read on Wikipedia ↗';
        linkEl.href = topic.wikiUrl;
      } else {
        linkEl.style.display = 'none';
      }
      modal.classList.add('open');
    });
  });

  closeBtn.addEventListener('click', () => modal.classList.remove('open'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.classList.remove('open'); });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });
}
