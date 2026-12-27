// Checks that every relative Markdown link in the frontend documentation points at a file that exists,
// and that `#anchor` fragments match a GitHub heading slug in the target file.
// External URLs are ignored. Run by `npm run docs:check`.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const roots = ['docs', 'components/ui-system', 'README.md', 'AGENTS.md', 'CLAUDE.md'];
const skip = new Set(['_generated', 'node_modules', '.next']);

function markdownFiles(target) {
  const full = path.join(root, target);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return full.endsWith('.md') ? [full] : [];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap(entry => (skip.has(entry.name) ? [] : markdownFiles(path.join(target, entry.name))));
}

const slugCache = new Map();
function slugsFor(file) {
  if (slugCache.has(file)) return slugCache.get(file);
  const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  const slugs = new Set();
  const counts = new Map();
  for (const m of text.matchAll(/^(#{1,6})\s+(.*?)\s*#*\s*$/gm)) {
    const heading = m[2].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_~]/g, '');
    const base = heading.trim().toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-');
    const n = counts.get(base) ?? 0;
    counts.set(base, n + 1);
    slugs.add(n === 0 ? base : `${base}-${n}`);
  }
  slugCache.set(file, slugs);
  return slugs;
}

const broken = [];
for (const file of roots.flatMap(markdownFiles)) {
  const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, ''); // links inside code fences are examples
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = match[1];
    if (/^(https?:|mailto:)/.test(target)) continue;
    const [filePart, ...anchorParts] = target.split('#');
    const anchor = anchorParts.join('#');
    const resolved = filePart ? path.resolve(path.dirname(file), decodeURIComponent(filePart)) : file;
    // A link that leaves this repository (to the sibling backend or the workspace README) cannot be checked in a single-repo checkout.
    if (path.relative(root, resolved).startsWith('..')) continue;
    if (!fs.existsSync(resolved)) { broken.push(`${path.relative(root, file)}: ${target}`); continue; }
    if (anchor && resolved.endsWith('.md') && !slugsFor(resolved).has(decodeURIComponent(anchor))) {
      broken.push(`${path.relative(root, file)}: ${target} (no such heading)`);
    }
  }
}
if (broken.length) { console.error(`Broken documentation links (${broken.length}):\n${broken.slice(0, 40).map(b => `  ${b}`).join('\n')}`); process.exit(1); }
console.log('Documentation links OK.');
