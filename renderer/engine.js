// The pet's brain: poses, physics, mouse handling and everything it does by
// itself. How the pet looks is in looks.js.
/* global window, document, performance, requestAnimationFrame, createLook */
(function () {
  const desk = window.desk || { // lets the page open in a plain browser for testing
    getInfo: async () => ({
      pet: { name: 'mochi', def: { type: 'procedural', lines: ['Hi!'] }, baseUrl: '' },
      screen: { floor: window.innerHeight - 10, left: 0, right: window.innerWidth, top: 0 },
    }),
    onInfo() {}, setCapture() {},
  };

  const GRAVITY = 2600;          // px/s^2
  const RUB_DISTANCE = 500;      // px of mouse rubbing over the pet to make it happy
  const DOUBLE_CLICK_MS = 260;
  const BUSY = ['drag', 'fall'];

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const bubble = document.getElementById('bubble');

  let info = null;
  let look = null;

  const pet = {
    x: 0, y: 0, vx: 0, vy: 0, facing: 1, state: 'idle', t: 0,
    targetX: null,
    swing: 0, swingV: 0, // pendulum when held by the scruff
  };
  const mouse = { x: -1, y: -1, vx: 0, lastVx: 0, over: false, capture: false };
  let press = null;   // { x, y, offX, offY, dragging, samples }
  let pendingClick = null;
  let nextIdleThink = 3;
  let rub = 0;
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
    const prevFloor = info && info.screen.floor;
    info = next;
    if (first) {
      const l = createLook(next.pet);
      try { await l.ready; } catch (e) { console.error(e); say(`Can't load art: ${e.message}`, 5); return; }
      look = l;
      pet.x = (next.screen.left + next.screen.right) / 2;
      pet.y = next.screen.floor;
      say(pickLine() || 'Hi!');
    } else if (!BUSY.includes(pet.state) && pet.y === prevFloor) {
      pet.y = next.screen.floor;
    }
    clampX();
  }

  desk.getInfo().then(applyInfo);
  desk.onInfo(applyInfo);

  /* ---------- small helpers ---------- */
  function onGround() { return Math.abs(pet.y - info.screen.floor) < 0.5; }
  function setState(s) {
    if (pet.state === s) return;
    pet.state = s; pet.t = 0;
  }
  function petH() {
    if (!look) return 80;
    return look.size.h;
  }
  function halfW() {
    if (!look) return 40;
    return look.size.w / 2;
  }
  function bounds() { return [info.screen.left + halfW(), info.screen.right - halfW()]; }
  function clampX() {
    if (!info) return;
    const [lo, hi] = bounds();
    pet.x = Math.max(lo, Math.min(hi, pet.x));
  }
  function pickLine() {
    const lines = look && look.lines;
    return lines && lines.length ? lines[Math.floor(Math.random() * lines.length)] : null;
  }
  function say(text, seconds = 2.2) {
    if (!text) return;
    bubble.textContent = text;
    bubble.classList.add('show');
    bubbleTimer = seconds;
  }

  /* ---------- walking ---------- */
  function wander() {
    const [lo, hi] = bounds();
    const range = 100 + Math.random() * 260;
    pet.targetX = pet.x + (Math.random() < 0.5 ? -range : range);
    pet.targetX = Math.max(lo, Math.min(hi, pet.targetX));
    if (Math.abs(pet.targetX - pet.x) > 20) setState('walk');
  }

  /* ---------- behaviour ---------- */
  function think(dt) {
    const oneShot = look.duration(pet.state);
    switch (pet.state) {
      case 'idle': {
        if (pet.t > nextIdleThink) {
          nextIdleThink = 3 + Math.random() * 7;
          pet.t = 0;
          if (Math.random() < 0.6) wander();
        }
        break;
      }
      case 'walk': {
        const dir = Math.sign(pet.targetX - pet.x);
        pet.facing = dir || pet.facing;
        pet.x += dir * look.walkSpeed * dt;
        if (Math.sign(pet.targetX - pet.x) !== dir) {
          pet.x = pet.targetX;
          setState('idle');
        }
        break;
      }
      case 'fall': {
        pet.vy += GRAVITY * dt;
        pet.x += pet.vx * dt; pet.y += pet.vy * dt;
        const [lo, hi] = bounds();
        if (pet.x < lo) { pet.x = lo; pet.vx = Math.abs(pet.vx) * 0.5; }
        if (pet.x > hi) { pet.x = hi; pet.vx = -Math.abs(pet.vx) * 0.5; }
        if (pet.y >= info.screen.floor) {
          pet.y = info.screen.floor;
          landed(pet.vy);
        }
        break;
      }
      default:
        if (oneShot && pet.t >= oneShot) setState('idle');
        break;
    }
  }

  function landed(vy) {
    const hard = vy > 900;
    pet.vx = 0; pet.vy = 0;
    if (hard) {
      setState('land');
    } else setState('idle');
  }

  /* ---------- mouse ---------- */
  function alphaAt(x, y) {
    if (x < 0 || y < 0) return false;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(x * dpr); const py = Math.round(y * dpr);
    if (px >= canvas.width || py >= canvas.height) return false;
    return ctx.getImageData(px, py, 1, 1).data[3] > 20;
  }
  function setCapture(on) {
    if (mouse.capture === on) return;
    mouse.capture = on;
    desk.setCapture(on);
  }
  function refreshHover() {
    if (press) return;
    mouse.over = alphaAt(mouse.x, mouse.y);
    document.body.classList.toggle('over', mouse.over);
    setCapture(mouse.over);
  }

  document.addEventListener('mousemove', (e) => {
    const dx = e.clientX - mouse.x; const dy = e.clientY - mouse.y;
    mouse.vx = dx; mouse.x = e.clientX; mouse.y = e.clientY;
    if (press) {
      press.samples.push({ x: mouse.x, y: mouse.y, t: performance.now() });
      if (press.samples.length > 6) press.samples.shift();
      const mx = mouse.x - press.x; const my = mouse.y - press.y;
      if (!press.dragging && Math.hypot(mx, my) > 5) startDrag();
      if (press.dragging) {
        pet.x = mouse.x + press.offX; pet.y = mouse.y + press.offY;
      }
      return;
    }
    refreshHover();
    // rubbing over the pet makes it happy
    if (mouse.over && !BUSY.includes(pet.state)) {
      rub += Math.hypot(dx, dy);
      if (rub > RUB_DISTANCE && pet.state !== 'happy') {
        rub = 0; setState('happy'); say('♥');
      }
    }
  });

  function startDrag() {
    press.dragging = true;
    clearTimeout(pendingClick); pendingClick = null;
    document.body.classList.add('dragging');
    // picked up by the scruff: hang just below the mouse
    press.offX = 0; press.offY = petH() * 0.95;
    pet.x = mouse.x; pet.y = mouse.y + press.offY;
    pet.swing = 0; pet.swingV = 0;
    setState('drag');
  }

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (!mouse.over) return;
    press = {
      x: e.clientX, y: e.clientY, offX: pet.x - e.clientX, offY: pet.y - e.clientY,
      dragging: false, samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }],
    };
    setCapture(true);
  });

  function onSingleClick() {
    if (BUSY.includes(pet.state)) return;
    setState('happy');
    say(pickLine());
  }
  function onDoubleClick() {
    setState('happy'); say('♪');
  }
  function handleClick() {
    if (pendingClick) { clearTimeout(pendingClick); pendingClick = null; onDoubleClick(); }
    else pendingClick = setTimeout(() => { pendingClick = null; onSingleClick(); }, DOUBLE_CLICK_MS);
  }

  function release() {
    const p = press; press = null;
    document.body.classList.remove('dragging');
    if (!p.dragging) { handleClick(); return; }
    // throw velocity from the last few mouse samples
    // (a mouse that stopped before letting go means a gentle drop, not a throw)
    const a = p.samples[0]; const b = p.samples[p.samples.length - 1];
    const dt = Math.max((b.t - a.t) / 1000, 0.016);
    const still = performance.now() - b.t > 80;
    const vx = still ? 0 : Math.max(-2500, Math.min(2500, (b.x - a.x) / dt));
    const vy = still ? 0 : Math.max(-2500, Math.min(2500, (b.y - a.y) / dt));
    pet.vx = vx; pet.vy = vy;
    pet.swing = 0; pet.swingV = 0;
    if (Math.abs(pet.vx) > 1500) { say('Wheee!'); }
    setState('fall');
  }
  document.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || !press) return;
    release();
    refreshHover();
  });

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
    think(dt);
    const airborne = BUSY.includes(pet.state) || pet.state === 'drag';
    if (!airborne && !onGround()) {
      if (pet.y < info.screen.floor) setState('fall'); else pet.y = info.screen.floor;
    }
    // the pendulum swing while held by the scruff
    if (pet.state === 'drag') {
      const ax = mouse.vx - mouse.lastVx;
      pet.swingV += (-16 * Math.sin(pet.swing) - 3 * pet.swingV - ax * 0.6) * dt;
      pet.swing = Math.max(-1, Math.min(1, pet.swing + pet.swingV * dt));
    }
    mouse.lastVx = mouse.vx; mouse.vx *= 0.5;

    blink.next -= dt;
    if (blink.next <= 0) { blink.until = time + 0.13; blink.next = 2.5 + Math.random() * 4; }
    const gx = mouse.x - pet.x; const gy = mouse.y - (pet.y - petH() * 0.6);
    const gl = Math.hypot(gx, gy) || 1;
    const gaze = { x: (gx / gl) * pet.facing, y: gy / gl };

    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const p = {
      state: pet.state, t: pet.t, time, facing: pet.facing, gaze, blink: time < blink.until,
    };
    ctx.save();
    ctx.translate(pet.x, pet.y);
    if (pet.state === 'drag') {
      const h = petH();
      ctx.translate(0, -h); ctx.rotate(pet.swing); ctx.translate(0, h);
    }
    look.draw(ctx, p);
    ctx.restore();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the speech bubble follows the pet's head
    bubble.style.left = `${pet.x}px`;
    bubble.style.top = `${pet.y - petH() - 44}px`;
    if (bubbleTimer > 0) { bubbleTimer -= dt; if (bubbleTimer <= 0) bubble.classList.remove('show'); }

    refreshHover();
  }

  // for tests and DevTools
  window.__deskdebug = {
    press: () => press && { ...press, samples: press.samples.length },
    state: () => ({ state: pet.state, x: Math.round(pet.x), y: Math.round(pet.y) }),
  };

  requestAnimationFrame(frame);
}());
