/* global panel, document */
const $ = (id) => document.getElementById(id);
let rows = []; let sel = -1; let timer = 0;

const ICONS = [
  [/\.(png|jpe?g|gif|webp|heic|svg|psd|ai)$/i, '🖼️'], [/\.(mp4|mov|mkv|webm|avi)$/i, '🎬'],
  [/\.(mp3|wav|m4a|flac|aac)$/i, '🎵'], [/\.(pdf)$/i, '📕'], [/\.(docx?|pages|rtf|txt|md)$/i, '📄'],
  [/\.(xlsx?|numbers|csv)$/i, '📊'], [/\.(pptx?|key)$/i, '📽️'], [/\.(zip|rar|7z|dmg|tar|gz)$/i, '🗜️'],
  [/\.app$/i, '🧩'], [/\.(js|ts|py|json|html|css|swift|java|c|cpp|go|rs)$/i, '🧑‍💻'],
];
const icon = (n) => (ICONS.find(([re]) => re.test(n)) || [0, '📁'])[1];
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60e3);
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
function el(tag, props = {}, ...kids) { const e = document.createElement(tag); Object.assign(e, props); kids.forEach((k) => e.append(k)); return e; }

function fileRow(f) {
  const btn = (t, title, fn) => { const b = el('button', { className: 'icon', textContent: t, title }); b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; };
  const r = el('div', { className: 'file' },
    el('span', { className: 'ic', textContent: icon(f.name) }),
    el('div', { className: 'meta' }, el('div', { className: 'nm', textContent: f.name }), el('div', { className: 'wh', textContent: `${f.where} · ${ago(f.mtime)}` })),
    el('div', { className: 'acts' },
      btn('↗', 'Open', () => panel.open(f.path)),
      btn('🔍', 'Show in Finder', () => panel.reveal(f.path)),
      btn('⧉', 'Copy path', () => { panel.copy(f.path); $('status').textContent = 'Path copied'; })));
  r.ondblclick = () => panel.open(f.path);
  r.onclick = () => select(rows.indexOf(r));
  r.file = f;
  return r;
}
function select(i) {
  rows.forEach((r) => r.classList.remove('sel'));
  sel = Math.max(-1, Math.min(rows.length - 1, i));
  if (rows[sel]) { rows[sel].classList.add('sel'); rows[sel].scrollIntoView({ block: 'nearest' }); }
}

async function showRecent() {
  const groups = await panel.recent();
  const out = $('out'); out.innerHTML = ''; rows = [];
  for (const [name, files] of Object.entries(groups)) {
    if (!files.length) continue;
    out.append(el('h2', { textContent: name }));
    for (const f of files) { const r = fileRow(f); rows.push(r); out.append(r); }
  }
  $('status').textContent = rows.length ? 'Recently changed files' : 'No recent files';
  sel = -1;
}
async function search(q) {
  if (!q.trim()) { showRecent(); return; }
  const files = await panel.search(q);
  if ($('q').value !== q) return; // typed more meanwhile
  const out = $('out'); out.innerHTML = ''; rows = [];
  for (const f of files) { const r = fileRow(f); rows.push(r); out.append(r); }
  $('status').textContent = files.length ? `${files.length}${files.length >= 60 ? '+' : ''} found` : 'Nothing found';
  select(0);
}
$('q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => search($('q').value), 120); };
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { select(sel + 1); e.preventDefault(); }
  if (e.key === 'ArrowUp') { select(sel - 1); e.preventDefault(); }
  if (e.key === 'Enter' && rows[sel]) {
    if (e.metaKey) panel.reveal(rows[sel].file.path); else panel.open(rows[sel].file.path);
  }
});
showRecent();
