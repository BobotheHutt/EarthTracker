// Builds the deployable site into ./_site and stamps it with the version (see below).
// Run by .github/workflows/pages.yml on every push to main. Run locally with: node tools/stamp.mjs
//
// What it does:
//   * copies only the files the site needs (not worker/, tools/, docs)
//   * writes an import map giving every JS module a ?v=<commit> URL (so browsers re-download
//     files exactly when they change; new files are picked up automatically)
//   * fills in the version/date/commit link in index.html (the footer shows them)
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = '_site';
const commit = process.env.GITHUB_SHA || 'local';
// Human-friendly version: <VERSION file>.<build number>, e.g. 1.0.12. The build number goes up on every
// deploy (GitHub's run counter), so it is also the cache-buster. Edit VERSION to bump the 1.0 part.
const base = readFileSync('VERSION', 'utf8').trim() || '1.0';
const version = `${base}.${process.env.GITHUB_RUN_NUMBER || 'local'}`;
const builtAt = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const f of ['index.html', 'favicon.svg', 'favicon.ico', 'CNAME']) cpSync(f, join(OUT, f));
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
html = html.replace('<!--IMPORTMAP-->', importMap)
  .replaceAll('__VERSION__', version)
  .replaceAll('__COMMIT__', commit)
  .replaceAll('__BUILD_DATE__', builtAt);

const left = html.match(/__[A-Z_]+__/g);
if (left) throw new Error('Unreplaced placeholders: ' + [...new Set(left)].join(', '));

writeFileSync(join(OUT, 'index.html'), html);
console.log(`Built ${OUT}/ version ${version} (${modules.length} modules mapped) at ${builtAt}`);
