// A small local file index for "Find files": walks your usual folders once
// (and again every 10 minutes), keeps names, paths and dates in memory,
// and answers searches instantly. Nothing leaves your computer.
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOTS = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies', 'Music'].map((d) => path.join(os.homedir(), d));
const SKIP = new Set(['node_modules', 'Library', '__pycache__', 'Pods', 'venv', 'vendor', 'DerivedData', 'Photos Library.photoslibrary']);
const PER_ROOT = 25000; // files per folder, so one huge folder can't crowd out the rest
const MAX_DEPTH = 7;

let index = [];
let building = null;
let builtAt = 0;

// breadth-first, so shallow (usually more useful) files are indexed first
async function walk(root, budget, out) {
  let level = [root];
  for (let depth = 0; depth <= MAX_DEPTH && level.length; depth++) {
    const next = [];
    for (const dir of level) {
      let entries;
      try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (budget.left <= 0) return;
        if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
        const full = path.join(dir, e.name);
        // apps and document bundles count as one file
        const bundle = /\.(app|bundle|photoslibrary|pages|numbers|key|xcodeproj|fcpbundle|logicx)$/i.test(e.name);
        if (e.isDirectory() && !bundle) { next.push(full); continue; }
        try {
          const st = await fs.promises.stat(full);
          out.push({ name: e.name, path: full, lower: e.name.toLowerCase(), mtime: st.mtimeMs, size: st.size });
          budget.left--;
        } catch { /* gone or unreadable */ }
      }
    }
    level = next;
  }
}

function build() {
  if (building) return building;
  building = (async () => {
    const out = [];
    for (const r of ROOTS) await walk(r, { left: PER_ROOT }, out);
    index = out; builtAt = Date.now(); building = null;
    return index.length;
  })();
  return building;
}

async function ready() {
  if (!builtAt) await build();
  else if (Date.now() - builtAt > 10 * 60e3) build(); // refresh in the background
}

function where(p) {
  const rel = path.relative(os.homedir(), path.dirname(p));
  return `~/${rel}`;
}
function pack(f) { return { name: f.name, path: f.path, where: where(f.path), mtime: f.mtime, size: f.size }; }

async function search(q, limit = 60) {
  await ready();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = index.filter((f) => words.every((w) => f.lower.includes(w) || f.path.toLowerCase().includes(w)));
  // names that start with the query first, then newest
  hits.sort((a, b) => (Number(b.lower.startsWith(words[0])) - Number(a.lower.startsWith(words[0]))) || b.mtime - a.mtime);
  return hits.slice(0, limit).map(pack);
}

// recent files grouped Today / Yesterday / This week
async function recent(limit = 80) {
  await ready();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = { Today: [], Yesterday: [], 'This week': [] };
  const sorted = index.filter((f) => f.mtime > today - 6 * 86400e3).sort((a, b) => b.mtime - a.mtime).slice(0, limit);
  for (const f of sorted) {
    if (f.mtime >= today) groups.Today.push(pack(f));
    else if (f.mtime >= today - 86400e3) groups.Yesterday.push(pack(f));
    else groups['This week'].push(pack(f));
  }
  return groups;
}

module.exports = { build, search, recent, count: () => index.length, ROOTS };
