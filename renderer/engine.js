// The pet's brain: poses, physics, mouse handling and everything it does by
// itself. How the pet looks is in looks.js.
/* global window, document, performance, requestAnimationFrame, createLook */
(function () {
  const desk = window.desk || { // lets the page open in a plain browser for testing
    getInfo: async () => ({
      pet: { name: 'mochi', def: { type: 'procedural', lines: ['Hi!'] }, baseUrl: '' },
      screen: { floor: window.innerHeight - 10, left: 0, right: window.innerWidth, top: 0 },
      savedX: null, scale: 1, settings: {},
    }),
    onInfo() {}, onSettings() {}, onUserIdle() {}, onCommand() {},
    setCapture() {}, saveX() {}, openMenu() {}, setScale() {},
  };

  const GRAVITY = 2600;          // px/s^2
  const RUB_DISTANCE = 500;      // px of mouse rubbing over the pet to make it happy
  const AWAY_SECONDS = 180;      // you're "away" after 3 minutes without mouse/keyboard
  const DOUBLE_CLICK_MS = 260;
  const BUSY = ['drag', 'fall'];

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const bubble = document.getElementById('bubble');

  let info = null;
  let look = null;
  let lookKey = '';
  let scale = 1;
  let settings = {};
  let userIdle = 0;   // seconds since the user last used mouse/keyboard

  const pet = {
    x: 0, y: 0, vx: 0, vy: 0, facing: 1, state: 'idle', t: 0,
    targetX: null,
    autoSleep: false,  // fell asleep because you were away
    lap: null,         // list of x positions to walk through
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
  let scaleSaveTimer = 0;

  window.__deskpet = pet; // handy for debugging in DevTools

  /* ---------- setup ---------- */
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function applySettings(s) {
    settings = { ...settings, ...s };
  }

  async function applyInfo(next) {
    const first = !info;
    const prevFloor = info && info.screen.floor;
    info = next;
    scale = next.scale || 1;
    applySettings(next.settings || {});
    const key = JSON.stringify([next.pet.name, next.pet.def]);
    if (key !== lookKey) {
      const l = createLook(next.pet);
      try { await l.ready; } catch (e) { console.error(e); say(`Can't load art: ${e.message}`, 5); return; }
      const morphing = look && !first;
      look = l; lookKey = key;
      if (morphing) setState('happy');
    }
    if (first) {
      pet.x = next.savedX != null ? next.savedX : (next.screen.left + next.screen.right) / 2;
      pet.y = next.screen.floor;
      say(pickLine() || 'Hi!');
    } else if (!BUSY.includes(pet.state) && pet.y === prevFloor) {
      pet.y = next.screen.floor;
    }
    clampX();
  }

  desk.getInfo().then(applyInfo);
  desk.onInfo(applyInfo);
  desk.onSettings((s) => { scale = s.scale; applySettings(s.settings); });
  desk.onUserIdle((secs) => {
    const wasAway = userIdle >= AWAY_SECONDS;
    userIdle = secs;
    if (wasAway && secs < 5 && pet.state === 'sleep' && pet.autoSleep) { wake(); say('Welcome back!'); }
  });
  desk.onCommand((name, arg) => runAction(name, arg));

  // everything the menus can ask for
  function runAction(name, arg) {
    if (!info || !look) return;
    switch (name) {
      case 'sleep': goToSleep(false); break;
      case 'wake': wake(); break;
      case 'hello':
        if (pet.state === 'sleep') wake();
        if (!BUSY.includes(pet.state)) setState('happy');
        say(pickLine() || 'Here!');
        break;
      case 'recall':
        reset();
        pet.x = (info.screen.left + info.screen.right) / 2;
        pet.y = info.screen.top + 120; pet.vx = 0; pet.vy = 0;
        setState('fall');
        break;
      case 'lap': startLap(); break;
      default: break;
    }
  }

  /* ---------- small helpers ---------- */
  function onGround() { return Math.abs(pet.y - info.screen.floor) < 0.5; }
  function setState(s) {
    if (pet.state === s) return;
    pet.state = s; pet.t = 0;
  }
  function reset() {
    pet.lap = null;
    if (pet.state === 'sleep') pet.autoSleep = false;
  }
  function petH() {
    if (!look) return 80;
    return look.size.h * scale;
  }
  function halfW() {
    if (!look) return 40;
    return (look.size.w * scale) / 2;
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

  /* ---------- sleeping ---------- */
  function goToSleep(auto) {
    if (pet.state === 'sleep') { pet.autoSleep = pet.autoSleep && auto; return; }
    if (BUSY.includes(pet.state)) return;
    reset();
    pet.autoSleep = auto;
    setState('sleep');
  }
  function wake() {
    if (pet.state !== 'sleep') return;
    pet.autoSleep = false;
    setState('land');
    say('...huh?');
  }

  /* ---------- walking ---------- */
  function startLap() {
    if (pet.state === 'sleep') wake();
    if (BUSY.includes(pet.state)) return;
    const [lo, hi] = bounds();
    const home = pet.x;
    pet.lap = pet.x - lo < hi - pet.x ? [hi, lo, home] : [lo, hi, home];
    pet.targetX = pet.lap.shift();
    setState('walk');
  }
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
        if (settings.sleepWhenAway && userIdle >= AWAY_SECONDS) { goToSleep(true); break; }
        if (pet.t > nextIdleThink) {
          nextIdleThink = 3 + Math.random() * 7;
          pet.t = 0;
          if (settings.stayPut) break;
          if (Math.random() < 0.6) wander();
        }
        break;
      }
      case 'walk': {
        const dir = Math.sign(pet.targetX - pet.x);
        pet.facing = dir || pet.facing;
        pet.x += dir * look.walkSpeed * scale * dt;
        if (Math.sign(pet.targetX - pet.x) !== dir) {
          pet.x = pet.targetX;
          if (pet.lap && pet.lap.length) { pet.targetX = pet.lap.shift(); break; }
          pet.lap = null;
          setState('idle');
          desk.saveX(pet.x);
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
          desk.saveX(pet.x);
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
    if (mouse.over && !['sleep', 'drag'].includes(pet.state) && !BUSY.includes(pet.state)) {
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
    if (pet.state === 'sleep') say('Hey!');
    reset();
    pet.autoSleep = false;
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
    if (pet.state === 'sleep') { wake(); return; }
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

  /* ---------- right-click: menu ---------- */
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!mouse.over) return;
    desk.openMenu({ state: pet.state });
  });

  // Ctrl + scroll (or a trackpad pinch) on the pet changes its size
  canvas.addEventListener('wheel', (e) => {
    if (!e.ctrlKey || !mouse.over) return;
    e.preventDefault();
    scale = Math.max(0.4, Math.min(2.5, scale * (1 - e.deltaY * 0.004)));
    say(`${Math.round(scale * 100)}%`, 0.8);
    clearTimeout(scaleSaveTimer);
    scaleSaveTimer = setTimeout(() => desk.setScale(scale), 300);
  }, { passive: false });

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
    ctx.scale(scale, scale);
    look.draw(ctx, p);
    ctx.restore();

    if (pet.state === 'sleep') drawZzz(pet.x + halfW() * 0.6, pet.y - petH() * 0.85);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the speech bubble follows the pet's head
    bubble.style.left = `${pet.x}px`;
    bubble.style.top = `${pet.y - petH() - 14 - 30 * scale}px`;
    if (bubbleTimer > 0) { bubbleTimer -= dt; if (bubbleTimer <= 0) bubble.classList.remove('show'); }

    refreshHover();
  }

  function drawZzz(x, y) {
    for (let i = 0; i < 3; i++) {
      const k = ((time * 0.6) + i / 3) % 1;
      ctx.globalAlpha = Math.sin(Math.PI * k);
      ctx.font = `700 ${14 + i * 2}px -apple-system, sans-serif`;
      ctx.fillStyle = '#3B2A1E';
      ctx.fillText('z', x + k * 18, y - k * 30);
    }
    ctx.globalAlpha = 1;
  }

  // for tests and DevTools
  window.__deskdebug = {
    petName: () => info && info.pet.name,
    run: runAction,
    press: () => press && { ...press, samples: press.samples.length },
    state: () => ({ state: pet.state, x: Math.round(pet.x), y: Math.round(pet.y) }),
  };

  requestAnimationFrame(frame);
}());
