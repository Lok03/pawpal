// The pet's brain. How the pet looks is in looks.js.
/* global window, document, performance, requestAnimationFrame, createLook */
(function () {
  const desk = window.desk || { // lets the page open in a plain browser for testing
    getInfo: async () => ({
      pet: { name: 'mochi', def: { type: 'procedural', lines: ['Hi!'] }, baseUrl: '' },
      screen: { floor: window.innerHeight - 10, left: 0, right: window.innerWidth, top: 0 },
    }),
    onInfo() {},
  };

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const bubble = document.getElementById('bubble');

  let info = null;
  let look = null;

  const pet = { x: 0, y: 0, facing: 1, state: 'idle', t: 0 };
  const mouse = { x: -1, y: -1 };
  const blink = { next: 2 + Math.random() * 3, until: 0 };
  let bubbleTimer = 0;
  let time = 0;

  window.__deskpet = pet; // handy for debugging in DevTools

  /* ---------- setup ---------- */
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  async function applyInfo(next) {
    const first = !info;
    info = next;
    if (first) {
      const l = createLook(next.pet);
      await l.ready;
      look = l;
      const { lines } = look;
      say((lines && lines[Math.floor(Math.random() * lines.length)]) || 'Hi!');
    }
    pet.x = (next.screen.left + next.screen.right) / 2;
    pet.y = next.screen.floor;
  }

  desk.getInfo().then(applyInfo);
  desk.onInfo(applyInfo);

  function say(text, seconds = 2.2) {
    bubble.textContent = text;
    bubble.classList.add('show');
    bubbleTimer = seconds;
  }

  document.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });

  /* ---------- drawing ---------- */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now; time += dt;
    requestAnimationFrame(frame); // keep going even if one frame goes wrong
    if (look && info) {
      try { step(dt); } catch (e) { console.error(e); }
    }
  }

  function step(dt) {
    pet.t += dt;
    blink.next -= dt;
    if (blink.next <= 0) { blink.until = time + 0.13; blink.next = 2.5 + Math.random() * 4; }
    const h = look.size.h;
    const gx = mouse.x - pet.x; const gy = mouse.y - (pet.y - h * 0.6);
    const gl = Math.hypot(gx, gy) || 1;

    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(pet.x, pet.y);
    look.draw(ctx, {
      state: pet.state, t: pet.t, time, facing: pet.facing,
      gaze: { x: gx / gl, y: gy / gl }, blink: time < blink.until,
    });

    bubble.style.left = `${pet.x}px`;
    bubble.style.top = `${pet.y - h - 14}px`;
    if (bubbleTimer > 0) { bubbleTimer -= dt; if (bubbleTimer <= 0) bubble.classList.remove('show'); }
  }

  requestAnimationFrame(frame);
}());
