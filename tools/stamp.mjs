// Builds the deployable site into ./_site and stamps it with the version (see below).
// Run by .github/workflows/pages.yml on every push to main. Run locally with: node tools/stamp.mjs
//
// What it does:
//   * copies only the files the site needs (not worker/, tools/, docs)
//   * writes an import map giving every JS module a ?v=<commit> URL (so browsers re-download
//     files exactly when they change; new files are picked up automatically)
//   * fills in the version/date/commit link in index.html and about.html (their footers show them)
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = '_site';
const commit = process.env.GITHUB_SHA || 'local';
// Human-friendly version from version.json (bumped automatically by the workflow on every push, e.g. 1.0.7).
// It changes on every deploy, so it doubles as the cache-buster for the JS modules.
const version = JSON.parse(readFileSync('version.json', 'utf8')).version;
const builtAt = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const f of ['index.html', 'about.html', 'favicon.svg', 'favicon.ico', 'CNAME', 'robots.txt', '404.html', 'og-image-v3.png']) cpSync(f, join(OUT, f));
for (const d of ['css', 'js', 'data']) cpSync(d, join(OUT, d), { recursive: true });

const walk = (dir) => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

// The detection worker is loaded with the version taken from app.js's own URL, so it is not in the map.
const modules = walk('js').filter(f => f.endsWith('.js') && !f.endsWith('detection-worker.js')).sort();
const imports = Object.fromEntries(modules.map(f => [`./${f}`, `./${f}?v=${version}`]));
const importMap = `<script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n</script>`;

let html = readFileSync(join(OUT, 'index.html'), 'utf8');
if (!html.includes('<!--IMPORTMAP-->')) throw new Error('index.html is missing the <!--IMPORTMAP--> marker');
html = html.replace('<!--IMPORTMAP-->', importMap);

// fill in the version, commit and date, and refuse to publish a page with one left over
const stampPage = (name, text) => {
  const out = text.replaceAll('__VERSION__', version).replaceAll('__COMMIT__', commit).replaceAll('__BUILD_DATE__', builtAt);
  const left = out.match(/__[A-Z_]+__/g);
  if (left) throw new Error(`Unreplaced placeholders in ${name}: ` + [...new Set(left)].join(', '));
  writeFileSync(join(OUT, name), out);
};
stampPage('index.html', html);
stampPage('about.html', readFileSync(join(OUT, 'about.html'), 'utf8'));
// Sitemap (lastmod is the build date)
writeFileSync(join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>https://earthtracker.net/</loc>\n    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>\n    <changefreq>hourly</changefreq>\n    <priority>1.0</priority>\n  </url>\n  <url>\n    <loc>https://earthtracker.net/about</loc>\n    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>\n  </url>\n</urlset>\n`);

console.log(`Built ${OUT}/ version ${version} (${modules.length} modules mapped) at ${builtAt}`);
