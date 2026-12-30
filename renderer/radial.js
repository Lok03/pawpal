// Fan-shaped menu: round buttons spread in an arc above whatever was
// right-clicked. Items: { icon, label, action, sub?: [items] , disabled? }.
// Choosing an item with "sub" opens that list as a new fan in the same place.
/* global window, document */
(function () {
  let root = null;
  let onCloseCb = null;

  function close() {
    if (!root) return;
    root.remove(); root = null;
    document.removeEventListener('keydown', onKey, true);
    if (onCloseCb) { const cb = onCloseCb; onCloseCb = null; cb(); }
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function open(cx, cy, items, { title, onClose } = {}) {
    if (root) { onCloseCb = null; close(); }
    onCloseCb = onClose || null;
    root = document.createElement('div');
    root.className = 'radial ui';
    // clicking anywhere outside the buttons closes the menu
    root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.target === root) close(); });

    const n = items.length;
    const R = 78 + Math.max(0, n - 5) * 11;
    // spread over the top half; flip below if too close to the top of the screen
    const below = cy - R - 60 < 0;
    const span = Math.min(Math.PI * 1.15, 0.42 * (n - 1) + 0.2);
    const mid = below ? Math.PI / 2 : -Math.PI / 2;
    const center = document.createElement('div');
    center.className = 'radial-title';
    center.textContent = title || '';
    center.style.left = `${cx}px`; center.style.top = `${cy + (below ? -18 : 18)}px`;
    if (title) root.appendChild(center);

    items.forEach((it, i) => {
      const a = n === 1 ? mid : mid - span / 2 + (span * i) / (n - 1);
      let x = cx + Math.cos(a) * R; let y = cy + Math.sin(a) * R;
      x = Math.max(36, Math.min(window.innerWidth - 36, x));
      y = Math.max(36, Math.min(window.innerHeight - 36, y));
      const b = document.createElement('button');
      b.className = 'radial-btn';
      b.disabled = !!it.disabled;
      b.innerHTML = `<span class="ic"></span><span class="lb"></span>`;
      b.querySelector('.ic').textContent = it.icon || '•';
      b.querySelector('.lb').textContent = it.label;
      b.style.left = `${cx}px`; b.style.top = `${cy}px`;
      b.style.transitionDelay = `${i * 18}ms`;
      root.appendChild(b);
      requestAnimationFrame(() => { b.style.left = `${x}px`; b.style.top = `${y}px`; b.classList.add('in'); });
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (it.sub) { open(cx, cy, it.sub, { title: it.label, onClose: onCloseCb }); return; }
        const act = it.action;
        close();
        if (act) act();
      });
    });
    document.body.appendChild(root);
    document.addEventListener('keydown', onKey, true);
  }

  window.Radial = { open, close, isOpen: () => !!root };
}());
