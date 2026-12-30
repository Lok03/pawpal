// The right-click menu: colourful pills in an arc above whatever was clicked.
// Items: { icon, img?, label, hint?, action, sub?: [items], disabled? }.
// "img" is a picture with the icon as a small badge; without it the icon is shown big.
// An item with "sub" opens a white card of round buttons next to the arc.
/* global window, document */
(function () {
  const COLORS = ['#F6D77C', '#F5B8AE', '#A9DACF', '#F3C195', '#A9C8F5', '#E9B7CB', '#CDBDF0', '#BFDDA0', '#F7C9A9'];
  const RX = 240; const RY = 200; const STEP = 0.54; // arc size, and the angle between pills
  const PILL = { w: 124, h: 46 };
  let root = null;
  let onCloseCb = null;

  function close() {
    if (!root) return;
    root.remove(); root = null;
    document.removeEventListener('keydown', onKey, true);
    if (onCloseCb) { const cb = onCloseCb; onCloseCb = null; cb(); }
  }
  function onKey(e) { if (e.key === 'Escape') close(); }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function button(it, className, color) {
    const b = document.createElement('button');
    b.className = className;
    b.disabled = !!it.disabled;
    b.style.setProperty('--c', color);
    b.innerHTML = '<span class="pic"><span class="ic"></span></span><span class="lb"></span>';
    if (it.img) {
      const img = document.createElement('img');
      img.src = it.img; img.alt = '';
      if (it.low) img.style.objectPosition = '50% 100%'; // lying poses sit at the bottom of the picture
      img.onerror = () => { img.remove(); b.classList.remove('art'); };
      b.querySelector('.pic').prepend(img); b.classList.add('art');
    }
    b.querySelector('.ic').textContent = it.icon ?? '•';
    b.querySelector('.lb').textContent = it.label;
    if (it.hint) { const k = document.createElement('kbd'); k.textContent = it.hint; b.append(k); }
    return b;
  }
  function run(it) { close(); if (it.action) it.action(); }

  function toggleCard(pill, items, cx) {
    const old = root.querySelector('.radial-card');
    const was = root.querySelector('.radial-btn.open');
    if (old) old.remove();
    if (was) was.classList.remove('open');
    root.classList.toggle('sub', was !== pill);
    if (was === pill) return;
    pill.classList.add('open');
    const card = document.createElement('div');
    card.className = 'radial-card';
    card.style.gridTemplateColumns = `repeat(${items.length > 4 ? 3 : 2}, 1fr)`;
    items.forEach((it, i) => {
      const b = button(it, 'radial-item', COLORS[(i * 2 + 4) % COLORS.length]);
      b.addEventListener('click', () => run(it));
      card.append(b);
    });
    root.append(card);
    // outside the arc on the pill's side, or on the other side if there's no room
    const w = card.offsetWidth; const h = card.offsetHeight;
    const px = parseFloat(pill.style.left); const py = parseFloat(pill.style.top);
    const edge = RX + PILL.w / 2 + 10;
    let x = px <= cx ? cx - edge - w : cx + edge;
    if (x < 8 || x + w > window.innerWidth - 8) x = px <= cx ? cx + edge : cx - edge - w;
    card.style.left = `${clamp(x, 8, window.innerWidth - w - 8)}px`;
    card.style.top = `${clamp(py - h / 2, 8, window.innerHeight - h - 8)}px`;
  }

  function open(petX, petY, items, { onClose } = {}) {
    if (root) { onCloseCb = null; close(); }
    onCloseCb = onClose || null;
    root = document.createElement('div');
    root.className = 'radial ui';
    // clicking anywhere outside the buttons closes the menu
    root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.target === root) close(); });

    // keep the whole arc on screen; flip it below the pet when she's near the top
    const cx = clamp(petX, RX + PILL.w / 2 + 8, window.innerWidth - RX - PILL.w / 2 - 8);
    const swing = (items.length-1)*STEP/2;
    const reach = Math.max(0, -Math.cos(swing)*RY);
    const cy = clamp(cx === petX ? petY : petY - 70, 32 + reach, window.innerHeight-32-reach);
    const up = cy - RY - PILL.h > 0 ? -1 : 1;
    items.forEach((it, i) => {
      const a = (i - (items.length - 1) / 2) * STEP;
      const b = button(it, 'radial-btn', COLORS[i % COLORS.length]);
      b.style.left = `${cx + Math.sin(a) * RX}px`;
      b.style.top = `${clamp(cy + up * Math.cos(a) * RY, PILL.h / 2 + 4, window.innerHeight - PILL.h / 2 - 4)}px`;
      b.style.setProperty('--r', `${-up * Math.sin(a) * 9}deg`);
      b.style.transitionDelay = `${i * 22}ms`;
      if (it.sub) b.classList.add('more');
      root.append(b);
      requestAnimationFrame(() => {
        b.classList.add('in');
        setTimeout(() => { b.style.transitionDelay = '0ms'; }, 400); // only the opening is staggered
      });
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (it.sub) toggleCard(b, it.sub, cx); else run(it);
      });
    });
    document.body.appendChild(root);
    document.addEventListener('keydown', onKey, true);
  }

  window.Radial = { open, close, isOpen: () => !!root };
}());
