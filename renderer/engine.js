// The pet's brain: poses, physics, mouse handling and everything it does by
// itself. How the pet looks is in looks.js, helpers are in helpers.js, the
// right-click menu is radial.js, cushions/plates/etc. are props.js.
/* global window, document, performance, requestAnimationFrame, createLook, createHelpers, createHome, drawOutfit, Radial, Props, Sound, MouseEvent */
(function () {
  const desk = window.desk || { // lets the page open in a plain browser for testing
    getInfo: async () => ({
      pet: { name: 'mochi', def: { type: 'procedural', lines: ['Hi!'] }, baseUrl: '' },
      forms: [],
      screen: { floor: window.innerHeight - 10, left: 0, right: window.innerWidth, top: 0 },
      savedX: null, scale: 1, settings: { windowJumps: 'sometimes', reminders: {}, helpers: 3, activity: 50, sound: {} },
    }),
    getWindows: async () => [],
    onInfo() {}, onSettings() {}, onWindows() {}, onUserIdle() {}, onCommand() {}, onClouds() {},
    setCapture() {}, saveX() {}, openMenu() {}, switchPet() {}, setScale() {}, openPanel() {}, crossTo() {}, setQuiet() {},
  };

  const GRAVITY = 2600;          // px/s^2
  const RUB_DISTANCE = 500;      // px of mouse rubbing over the pet to make it happy
  const AWAY_SECONDS = 180;      // you're "away" after 3 minutes without mouse/keyboard
  const DOUBLE_CLICK_MS = 260;
  const JUMP_CHANCE = { off: 0, rarely: 0.05, sometimes: 0.15, often: 0.35 };
  const BUSY = ['drag', 'fall', 'jump', 'peek', 'edgewalk', 'fly', 'curl', 'uncurl', 'morph', 'climb', 'prepare'];

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const bubble = document.getElementById('bubble');

  let info = null;
  let look = null;
  let lookKey = '';
  let previousForm = null;
  const MORPH_DURATION = 0.72;
  let artRequest = 0;
  let scale = 1;
  let settings = { windowJumps: 'sometimes', reminders: {}, helpers: 3, activity: 50, sound: {} };
  let perches = [];   // visible top edges of other windows: { id, x, y, segs: [[x1, x2]] }
  let clouds = [];    // little clouds above the head: pinned to-dos, countdowns
  let userIdle = 0;   // seconds since the user last used mouse/keyboard


  const pet = {
    x: 0, y: 0, vx: 0, vy: 0, facing: 1, state: 'idle', t: 0,
    targetX: null,
    strideDistance: 0, // distance travelled at 100% size, independent of refresh rate
    perch: null,       // { id, wx } when sitting on a window
    peek: null,        // { side: -1 | 1, amount } when hiding at a screen edge
    ball: false,       // curled up into a ball
    autoSleep: false,  // fell asleep because you were away
    lap: null,         // list of x positions to walk through
    edge: null,        // walking round the screen edges: { s, end }
    fly: null,         // { x0, y0 }
    meal: null,        // { x, y, full, phase, t }
    swing: 0, swingV: 0, // pendulum when held by the scruff
    squash: 0, headTilt: 0,
    fromDrag: false, impact: null, turned: false,
  };
  const mouse = { x: -1, y: -1, over: false, capture: false, movedAt: -9999 };
  let press = null;   // { x, y, offX, offY, dragging, samples, target, hand }
  let pendingClick = null;
  let pressDepth = 0;
  let nextIdleThink = 3;
  let rub = 0; let rubbing = 0;
  const blink = { next: 2 + Math.random() * 3, until: 0 };
  let bubbleTimer = 0, reminding = false;
  const queuedReminders = [];
  let time = 0;
  let viewIndex = 0; let viewUntil = 0; let viewScroll = 0;
  let lookLevel = 0; // which way the head is turned on screen: -2 far left ... 2 far right
  let puffs = [];
  let floats = [];
  let cushionK = 0;
  let hand = null;    // petting hand mode: { since }
  let home = null, chaseAfter = 0, dancingUntil = 0;
  let nextBond = 0, rollAngle = 0, night = false, nextClock = 0;
  const dancing = () => !settings.quiet && (time < danceEnd || time < dancingUntil || helpers.family.mode === 'dance');
  function bond() {
    if (time < nextBond || settings.quiet) return;
    nextBond = time + 4;
    lastTouch=time; settings.bond=(settings.bond||0)+1; desk.bond?.();
    world.floatText('♥',pet.x,pet.y-petH());
  }
  function group(mode) {
    if (settings.quiet) { say('Quiet mode is on'); return; }
    danceEnd = 0;
    if (mode === 'dance') dancingUntil = time + 12;
    else dancingUntil = 0;
    if (['sleep','yawn'].includes(pet.state)) wake();
    if (mode==='parade' && canAct() && !settings.stayPut) wander();
    helpers.family.start(mode);
    bond();
  }
  function useRoom(action) {
    if (action==='type') {
      desk.setTyping?.(settings.typeAlong==='active' ? 'always' : 'active');
      say(settings.typeAlong==='active' ? 'Keyboard ready!' : 'Type something!');
    } else if (['sleep','eat'].includes(action)) runAction(action);
    else group(action);
  }
  const advanceRig=PetRig.create();
  let avoidUntil=0, lastTouch=0, lastThrow=-100, lastCoffee=0, work=0, shake=0, tumble=0, plane=null;
  let nextExplore=600, correctionUntil=0, nextAffection=180;
  function flyNote(text) {
    const receiver=helpers.list().find(h=>h.state==='idle' && h.trait==='Naughty') || helpers.list().find(h=>h.state==='idle');
    plane={x:pet.x,y:pet.y-petH()*0.58,t:0,tx:receiver?.x ?? pet.x+pet.facing*180,ty:receiver?.y ?? pet.y,receiver,text};
  }
  function celebration() {
    group('dance');
    for(let i=0;i<16;i++) floats.push({text:i%2?'✦':'♥',x:pet.x+(Math.random()-0.5)*180,y:pet.y-40-Math.random()*60,vy:-40-Math.random()*85,life:1.6,size:10+Math.random()*8,color:i%2?'#ffb335':'#ef6682'});
  }
  const typing = { last: -Infinity, side: 0, taps: [-Infinity, -Infinity], keys: [12, 17] };
  // Count only free idle time. Draw without replacement so each pastime gets a turn.
  let freeTime = 10 + Math.random()*12, lastPastime, napLength = 0, danceEnd = 0;
  const pastimes = [];
  function pastime(dt) {
    if (!look.hasHands || pet.ball || pet.perch || press || helpers.family.mode || !activity()) return false;
    freeTime -= dt * activity();
    if (freeTime > 0) return false;
    freeTime = 16 + Math.random()*18;
    if (!pastimes.length) pastimes.push('read','dance','sing','nap');
    const choices = pastimes.filter(name => name !== lastPastime);
    lastPastime = choices[Math.floor(Math.random()*choices.length)];
    pastimes.splice(pastimes.indexOf(lastPastime),1);
    if (lastPastime === 'nap') {
      goToSleep(false);
      napLength = 12 + Math.random()*10;
    } else if (lastPastime === 'dance') danceEnd = time + 8;
    else runAction(lastPastime);
    return true;
  }

  function tap() {
    if (settings.quiet || settings.typeAlong === 'off' || !look || pet.meal || pet.ball) return;
    danceEnd = 0;
    if (napLength || ['stretch','read','sing'].includes(pet.state)) setState('idle');
    if (pet.state === 'walk' && onGround() && !pet.lap) setState('idle');
    if (!['idle', 'type'].includes(pet.state)) return;
    if (time - typing.last > 0.065) Sound.play('key');
    const delta=time-typing.last;
    work=delta>60?0:work+Math.min(2,delta);
    if (work>1200 && time-lastCoffee>1200) { lastCoffee=time; work=0; flyNote('☕'); say('Coffee break?'); }
    typing.last = time;
    const i = typing.side ^= 1;
    typing.taps[i] = time;
    // Alternate hands. Key positions are cosmetic, never derived from input.
    typing.keys[i] = 10 * Math.floor(Math.random() * 3) + 1 + i * 5 + Math.floor(Math.random() * 3);
  }
  desk.onTap?.(tap);
  let lookBack = 0;
  // where it looks (-1..1, x is forwards): the eyes get there first, then the head
  const eyes = { x: 0, y: 0 };
  const head = { x: 0, y: 0, roll: 0, vx: 0, vy: 0, vr: 0, ear: 0, ve: 0, facing: 1 };
  const glance = { x: 0, y: 0, roll: 0, head: 1, next: 0 };
  const aim = { x: 0, y: 0 }; // where the head is heading
  let earFlick = -9;
  let scaleSaveTimer = 0;

  /* ---------- the world, as the helpers see it ---------- */
  const world = {
    pet, mouse,
    scale: () => scale,
    screen: () => info.screen,
    petH: () => petH(),
    halfW: () => halfW(),
    perches: () => perches,
    quiet: () => !!settings.quiet,
    still: () => !!settings.stayPut,
    activity, dancing, home: () => home,
    lit: () => typing.keys.filter((_,i) => time-typing.taps[i]<0.14),
    sound: (n) => Sound.play(n),
    petBumped() { if (['idle', 'walk', 'type'].includes(pet.state) && !pet.ball) { setState('surprise'); say('Oof!', 1); } },
    floatText: (t, x, y) => floats.push({ text: t, x, y, vy: -40, life: 1, size: 16 }),
    drawPlate: (c, x, y, s, full) => Props.plate(c, x, y, s * scale, full),
    drawSlingshot: (x0, y0, x1, y1) => {
      const dpr = window.devicePixelRatio || 1;
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); Props.slingshot(ctx, x0, y0, x1, y1); ctx.restore();
    },
  };
  const helpers = createHelpers(world);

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
    if (s.quiet && !settings.quiet) say('Shh… 🤫');
    settings = { ...settings, ...s };
    if (settings.quiet) {
      dancingUntil = danceEnd = 0;
      if (napLength || ['read','sing'].includes(pet.state)) setState('idle');
    }
    if (settings.quiet || settings.typeAlong === 'off') {
      typing.last = -Infinity;
      typing.taps.fill(-Infinity);
    }
    helpers.setTarget(settings.helpers ?? 3);
    const snd = settings.sound || {};
    Sound.configure({ on: snd.on && !settings.quiet, vol: snd.volume, files: info && info.pet.def.sounds, baseUrl: info ? info.pet.baseUrl : '' });
  }

  async function applyInfo(next) {
    const request = ++artRequest;
    const first = !look;
    const oldName = info && info.pet.name;
    const prevFloor = info && info.screen.floor;
    const from = info && info.screen;
    info = next;
    if (from && from.id !== next.screen.id) changeScreen(from.bounds.x - next.screen.bounds.x, from.bounds.y - next.screen.bounds.y);
    scale = next.scale || 1;
    applySettings(next.settings || {});
    const key = JSON.stringify([next.pet.name, next.pet.def]);
    if (key !== lookKey) {
      const l = createLook(next.pet);
      try { await l.ready; } catch (e) { console.error(e); say(`Can't load art: ${e.message}`, 5); return; }
      if (request !== artRequest) return;
      const morphing = look && !first;
      const animate = morphing && next.forms?.includes(oldName) && oldName !== next.pet.name
        && !pet.ball && !pet.meal && !BUSY.includes(pet.state);
      if (animate) previousForm = { name: oldName, look };
      look = l; lookKey = key;
      viewUntil = 0;
      Props.load(next.pet.def.props, next.pet.baseUrl);
      helpers.setLook(next.pet.def, next.pet.baseUrl, look);
      if (animate) {
        pet.lap = null;
        setState('morph');
      } else if (morphing && pet.state !== 'drag') { puff(); pet.ball = false; setState('happy'); }
    }
    if (home) home = createHome(next.screen,home.cx,scale);
    if (first) {
      pet.x = next.savedX != null ? next.savedX : (next.screen.left + next.screen.right) / 2;
      pet.y = next.screen.floor;
      say(pickLine() || 'Hi!');
      desk.ready?.();
    } else if (!pet.perch && !BUSY.includes(pet.state) && pet.y === prevFloor) {
      pet.y = next.screen.floor;
    }
    clampX();
  }

  // she's on another monitor now: same spot on the desk, new window coordinates
  function changeScreen(dx, dy) {
    pet.x += dx; pet.y += dy; mouse.x += dx; mouse.y += dy;
    pet.perch = null; pet.meal = null;
    if (press) { press.x += dx; press.y += dy; press.newScreen = true; }
    for (const h of helpers.list()) { // the helpers come along
      if (h === (press && press.target)) continue;
      Object.assign(h, { x: pet.x, y: pet.y - petH(), vx: (Math.random() - 0.5) * 300, vy: 0, on: null, gy: null, carry: null, state: 'air', t: 0 });
    }
  }

  desk.getInfo().then(applyInfo);
  desk.getWindows().then((w) => { perches = w || []; });
  desk.onInfo(applyInfo);
  desk.onSettings((s) => {
    scale = s.scale;
    if (home) home = createHome(info.screen,home.cx,scale);
    applySettings(s.settings);
  });
  desk.onWindows((w) => { perches = w || []; });
  desk.onClouds((c) => { clouds = c || []; });
  desk.onUserIdle((secs) => {
    const wasAway = userIdle >= AWAY_SECONDS;
    userIdle = secs;

    if (wasAway && secs < 5 && pet.state === 'sleep' && pet.autoSleep) { wake(); say('Welcome back!');
      if (!settings.stayPut && !settings.quiet && !pet.perch) {
        const [lo,hi]=bounds();
        pet.targetX=Math.max(lo,Math.min(hi,mouse.x));
        if (mouse.x>=0) setState('walk');
        helpers.family.start('hug');
      } }
    if (hand && secs > 60) endHand();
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
        if (!pet.ball && !BUSY.includes(pet.state)) setState('happy');
        say(pickLine() || 'Here!'); Sound.play('happy');
        break;
      case 'recall':
        reset();
        pet.x = (info.screen.left + info.screen.right) / 2;
        pet.y = info.screen.top + 120; pet.vx = 0; pet.vy = 0;
        setState('fall');
        break;
      case 'morph': morph(arg); break;
      case 'lap': startLap(); break;
      case 'edgewalk': startEdgeWalk(); break;
      case 'jumpUp': { const t = findJumpTarget(); if (t) jumpTo(t); else say('No window to sit on'); break; }
      case 'jumpDown': jumpDown(); break;
      case 'peek': reset(); enterPeek(pet.x < (info.screen.left + info.screen.right) / 2 ? -1 : 1, pet.y - 120); break;
      case 'unpeek': leavePeek(); break;
      case 'ball': curlUp(); break;
      case 'unball': uncurl(); break;
      case 'tilt': if (canAct()) setState('tilt'); break;
      case 'eat': startMeal(arg); break;
      case 'clean': case 'fish':
        if (canAct()) { pet.lap=null; setState(name); }
        break;
      case 'plane': flyNote('♥'); break;
      case 'pocket': say('Pocket · '+arg+' files'); break;
      case 'reunion': if(!settings.quiet){say('I missed you! ♥');celebration();}break;
      case 'power': if(!settings.quiet){say(arg); if(canAct())setState('tilt');}break;
      case 'celebrate': if(!settings.quiet) celebration(); break;
      case 'correct': if(!settings.quiet){ correctionUntil=time+1.2; say('Undo… redo?',1.2); } break;
      case 'climb': {
        if(!canAct()) break;
        const w=findJumpTarget();
        if(!w){say('No window within reach');break;}
        pet.climb={...w,fromX:pet.x,fromY:pet.y};
        pet.perch=null;pet.lap=null;setState('climb');break;
      }
      case 'windowPeek':
        if(pet.perch && canAct())setState('windowPeek');
        else say('Put me on a window first');
        break;
      case 'read': if (canAct() && look.hasHands) setState('read'); break;
      case 'sing': if (canAct()) { setState('sing'); Sound.play('sing'); } break;
      case 'fly': startFly(); break;
      case 'hand': if (hand) endHand(); else startHand(); break;
      case 'home':
        home = home ? null : createHome(info.screen,pet.x,scale);
        if (home && !pet.perch && onGround() && !settings.stayPut && canAct()) {
          pet.targetX = home.cx; setState('walk');
        }
        break;
      case 'group': group(arg); break;
      case 'music': if (settings.dance && !settings.quiet) dancingUntil = arg ? time + 3 : 0; break;
      case 'helperOut': helpers.setTarget(Math.min(helpers.MAX, helpers.count() + 1)); break;
      case 'helpersBack':
        helpers.recallAll(); helpers.setTarget(0);
        setTimeout(() => helpers.setTarget(settings.helpers ?? 3), 30000); // they come back out later
        break;
      case 'alarm': remind(arg || 'Time!'); break;
      case 'found': if (pet.state === 'sleep') wake(); if (canAct()) setState('happy'); say(arg || 'Here you go!'); break;
      case 'type': {
        const mode = settings.typeAlong === 'always' ? 'off' : settings.typeAlong === 'active' ? 'always' : 'active';
        desk.setTyping?.(mode);
        say(mode === 'active' ? 'Type something!' : mode === 'always' ? 'Keyboard ready!' : 'Keyboard away');
        break;
      }
      default: break;
    }
  }

  /* ---------- small helpers ---------- */
  function setState(s) {
    if (pet.state === s) return;
    if (pet.state === 'sleep') Sound.stopSnore?.();
    danceEnd = 0;
    if (s !== 'sleep') napLength = 0;
    if (pet.state === 'morph') previousForm = null;
    if (pet.state === 'land') pet.impact = null;
    if (s === 'walk' || s === 'edgewalk') pet.strideDistance = 0;
    pet.state = s; pet.t = 0; pet.turned = false;
  }
  function canAct() { return !BUSY.includes(pet.state) && pet.state !== 'drag' && !pet.ball && !pet.meal; }
  function reset() {
    leavePeek(true);
    pet.perch = null; pet.lap = null; pet.edge = null; pet.fly = null;
    if (pet.state === 'sleep') pet.autoSleep = false;
  }
  function petH() {
    if (!look) return 80;
    return (pet.ball ? look.ballSize : look.size.h) * scale;
  }
  function halfW() {
    if (!look) return 40;
    return ((pet.ball ? look.ballSize : look.size.w) * scale) / 2;
  }
  function screenLR() { return [info.screen.left + halfW(), info.screen.right - halfW()]; }
  function bounds() {
    if (pet.perch) {
      const seg = currentSeg();
      if (seg) return [seg[0] + halfW() * 0.5, seg[1] - halfW() * 0.5];
    }
    return screenLR();
  }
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
    if (!text || reminding) return;
    bubble.textContent = text;
    bubble.classList.add('show');
    bubbleTimer = seconds;
  }
  function puff(cy = pet.y - petH() / 2) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      puffs.push({ x: pet.x, y: cy, vx: Math.cos(a) * 160, vy: Math.sin(a) * 120, life: 0.55, r: 10 + Math.random() * 10 });
    }
    Sound.play('morph');
  }
  function activity() { return (settings.activity ?? 50) / 50; } // 0..2, 1 = normal

  /* ---------- sleeping ---------- */
  function goToSleep(auto) {
    napLength = 0;
    if (pet.state === 'sleep' || pet.state === 'yawn') { pet.autoSleep = pet.autoSleep && auto; return; }
    if (BUSY.includes(pet.state) && pet.state !== 'peek') return;
    reset();
    pet.autoSleep = auto;
    pet.meal = null;
    if (pet.ball) { setState('sleep'); return; }
    setState('yawn'); // the yawn ends in sleep
    Sound.play('yawn');
  }
  function wake() {
    if (pet.state !== 'sleep' && pet.state !== 'yawn') return;
    pet.autoSleep = false;
    setState(pet.ball ? 'idle' : 'land');
    say('...huh?');
  }

  /* ---------- forms and ball ---------- */
  function morph(name) {
    if (!name || BUSY.includes(pet.state) || pet.state === 'drag') return;
    if (pet.state === 'sleep') wake();
    pet.meal = null;
    desk.switchPet(name);
  }
  function nextForm() {
    const forms = (info && info.forms) || [];
    if (forms.length < 2) return null;
    return forms[(forms.indexOf(info.pet.name) + 1) % forms.length];
  }
  function curlUp() {
    if (pet.ball || BUSY.includes(pet.state) || pet.state === 'drag') return;
    if (pet.state === 'sleep') wake();
    pet.meal = null;
    setState('curl'); Sound.play('helper');
  }
  function uncurl() {
    if (!pet.ball) return;
    pet.ball = false; setState('uncurl'); Sound.play('happy');
  }

  /* ---------- windows to sit on ---------- */
  function perchById(id) { return perches.find((p) => p.id === id); }
  function currentSeg() {
    const p = pet.perch && perchById(pet.perch.id);
    if (!p) return null;
    return p.segs.find(([s, e]) => pet.x >= s - 4 && pet.x <= e + 4) || null;
  }
  function groundY() {
    const p = pet.perch && perchById(pet.perch.id);
    return p ? p.y : info.screen.floor;
  }
  function onGround() { return Math.abs(pet.y - groundY()) < 0.5; }
  function sitOn(p) { pet.perch = { id: p.id, wx: p.x }; pet.y = p.y; }
  function findJumpTarget() {
    if (!info) return null;
    const here = groundY();
    let best = null;
    for (const p of perches) {
      if (pet.perch && p.id === pet.perch.id) continue;
      const rise = here - p.y;
      if (rise < 40 || rise > 480) continue;
      for (const [s, e] of p.segs) {
        const lo = s + halfW(); const hi = e - halfW();
        if (hi <= lo) continue;
        const x = Math.max(lo, Math.min(hi, pet.x + (Math.random() - 0.5) * 120));
        const d = Math.abs(x - pet.x);
        if (d > 520) continue;
        if (!best || d + rise * 0.5 < best.score) best = { id: p.id, x, y: p.y, score: d + rise * 0.5 };
      }
    }
    return best;
  }
  function launch(tx, ty) {
    if(pet.state!=='prepare' && !pet.ball){
      pet.launchGoal={tx,ty};setState('prepare');return;
    }
    const dx = tx - pet.x; const dy = ty - pet.y;
    const T = 0.5 + Math.min(Math.abs(dx), 500) / 1100 + Math.max(0, -dy) / 2000;
    pet.vx = dx / T;
    pet.vy = (dy - 0.5 * GRAVITY * T * T) / T;
    pet.facing = Math.sign(dx) || pet.facing;
    pet.perch = null; pet.lap = null;
    setState('jump');
  }
  function jumpTo(t) { if (pet.state === 'sleep') wake(); launch(t.x, t.y); }
  function jumpDown() {
    if (!pet.perch) return;
    const dir = pet.x > (info.screen.left + info.screen.right) / 2 ? -1 : 1;
    let tx = pet.x + dir * (60 + Math.random() * 80);
    tx = Math.max(info.screen.left + halfW(), Math.min(info.screen.right - halfW(), tx));
    launch(tx, info.screen.floor);
  }

  /* ---------- hiding at the screen edge ---------- */
  function enterPeek(side, y) {
    pet.perch = null; pet.lap = null;
    pet.peek = { side, amount: 0.4 };
    pet.y = Math.max(info.screen.top + 60, Math.min(info.screen.floor - 40, y));
    pet.vx = 0; pet.vy = 0;
    setState('peek');
  }
  function leavePeek(silent) {
    if (!pet.peek) return;
    const { side } = pet.peek;
    pet.peek = null;
    if (silent) return;
    pet.x = side < 0 ? info.screen.left + halfW() + 10 : info.screen.right - halfW() - 10;
    pet.vx = -side * 250; pet.vy = -500;
    pet.facing = -side;
    setState('fall');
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
    const range = 100 + Math.random() * 260 * Math.min(1.5, activity());
    pet.targetX = pet.x + (Math.random() < 0.5 ? -range : range);
    pet.targetX = Math.max(lo, Math.min(hi, pet.targetX));
    if (Math.abs(pet.targetX - pet.x) > 20) setState('walk');
  }

  // walk all the way round the screen: along the floor, up the right side,
  // across the top upside down, down the left side and back home
  function edgeGeom() {
    const sc = info.screen;
    return { L: sc.left, R: sc.right, T: sc.top, B: sc.floor, W: sc.right - sc.left, H: sc.floor - sc.top };
  }
  function startEdgeWalk() {
    if (pet.state === 'sleep') wake();
    if (!canAct() && pet.state !== 'walk') return;
    const g = edgeGeom();
    reset();
    pet.y = g.B;
    const start = pet.x - g.L;
    pet.edge = { s: start, end: start + 2 * g.W + 2 * g.H };
    setState('edgewalk');
  }
  // position along the perimeter, measured from the bottom-left corner going right
  function edgePose(s) {
    const g = edgeGeom(); const P = 2 * g.W + 2 * g.H;
    let d = ((s % P) + P) % P;
    if (d < g.W) return { x: g.L + d, y: g.B, rot: 0 };
    d -= g.W;
    if (d < g.H) return { x: g.R, y: g.B - d, rot: -Math.PI / 2 };
    d -= g.H;
    if (d < g.W) return { x: g.R - d, y: g.T, rot: Math.PI };
    d -= g.W;
    return { x: g.L, y: g.T + d, rot: Math.PI / 2 };
  }
  function stopEdgeWalk() {
    if (!pet.edge) return;
    const p = edgePose(pet.edge.s);
    pet.edge = null;
    pet.x = Math.max(info.screen.left + halfW(), Math.min(info.screen.right - halfW(), p.x));
    pet.y = Math.max(info.screen.top + petH(), p.y);
    pet.vx = 0; pet.vy = 0;
    setState(Math.abs(pet.y - info.screen.floor) < 1 ? 'idle' : 'fall');
  }

  /* ---------- flying, eating ---------- */
  function startFly() {
    if (pet.state === 'sleep') wake();
    if (!canAct() && pet.state !== 'walk') return;
    reset();
    pet.fly = { x0: pet.x, y0: pet.y };
    setState('fly');
  }
  function startMeal(kind) {
    if (pet.meal) return;
    if (pet.state === 'sleep' || pet.state === 'yawn') wake();
    if (pet.ball) uncurl();
    if (pet.perch) { jumpDown(); setTimeout(()=>startMeal(kind), 1500); return; }
    if (BUSY.includes(pet.state) || pet.state === 'drag') { setTimeout(()=>startMeal(kind), 1200); return; }
    const side = pet.x > (info.screen.left + info.screen.right) / 2 ? -1 : 1;
    const x = pet.x + side * (halfW() * 0.9 + 18 * scale);
    pet.lap = null;
    setState('idle');
    const favourite=info.pet.name==='girl'?'cake':'carrot';
    const meal = { ...Kitchen.prepare(kind,favourite), x, offset: (x-pet.x)/scale, y: groundY(), full: true, phase: 'coming', t: 0, bites: 0 };
    pet.meal = meal;
    say(meal.favourite ? meal.name+'! My favourite ♥' : meal.name+' time!',1.5);
    const arrive = (h) => {
      if (pet.meal !== meal || meal.phase !== 'coming') return;
      meal.phase = 'eating'; meal.t = 0;
      if (h) meal.handoff = Math.max(0,(meal.y-h.y)/scale)+helpers.height(h)/scale;
      if (meal.courier?.carry?.onArrive === arrive) {
        meal.courier.carry = null;
        meal.courier.state = 'idle';
        meal.courier.t = 0;
      }
      pet.facing = side; setState('eat');
    };
    if ((settings.helpers ?? 3) > 0) meal.courier = helpers.deliver(x - side * 4, meal.y, arrive);
    else setTimeout(() => { puff(); arrive(null); }, 600);
    setTimeout(() => arrive(null), 6000); // in case the helper got distracted
  }
  function updateMeal(dt) {
    const m = pet.meal;
    if (!m) return;
    m.t += dt;
    if (m.phase === 'eating') {
      if (['drag', 'fall', 'jump'].includes(pet.state)) { pet.meal = null; return; } // picked up mid-meal
      if (pet.state !== 'eat') setState('eat');
      if (m.bites < m.count && m.t >= 0.4 + (0.54 + m.bites)*m.speed) {
        m.bites++;
        if(m.kind==='cookie' && m.bites===2) flyNote('🍪');
        if(m.bites===3 && helpers.list().some(h=>h.trait==='Naughty' && h.state==='idle')) flyNote(m.icon);
        Sound.play('eat');
        const y = pet.y - petH() * 0.45;
        for (const side of [-1, 1]) floats.push({ text: '•', x: pet.x + side * 9 * scale, y, vy: -24, life: 0.38, size: 8 });
      }
      if (m.t > m.duration) {
        m.full=false; m.phase='done'; m.t=0; setState('happy'); bond();
        if(m.favourite) celebration();
        say(m.favourite?'Again, please! ♥':'So full~');
      }
    } else if (m.phase === 'done' && m.t > 1.2) {
      const h = helpers.list().filter(o => o.state === 'idle' && !o.carry).sort((a,b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
      if (h) helpers.takeAway(h);
      pet.meal = null;
    }
  }

  /* ---------- reminders ---------- */
  const reminderClock = { water: performance.now(), stretch: performance.now(), meal: '' };
  function remind(text) {
    if (reminding) { queuedReminders.push(text); return; }
    if (pet.state === 'sleep' || pet.state === 'yawn') wake();
    if (canAct()) setState('happy');
    say(text, 10);
    reminding = true;
    Sound.play('chime');
  }
  // from bedtime until 5 in the morning: no water or stretch reminders
  function lateNight() {
    const m = /^(\d{1,2}):(\d{2})$/.exec(settings.bedtime || '');
    if (!m) return false;
    const d = new Date(); const at = d.getHours() * 60 + d.getMinutes(); const bed = m[1] * 60 + Number(m[2]);
    return bed < 300 ? at >= bed && at < 300 : at >= bed || at < 300;
  }
  setInterval(() => {
    const r = settings.reminders || {};
    const late = lateNight();
    if (!info || userIdle > 120) return; // don't nag an empty room
    const now = performance.now();
    if (r.water && !late && now - reminderClock.water > 45 * 60e3) { reminderClock.water = now; remind('Time for some water! 💧'); return; }
    if (r.stretch && !late && now - reminderClock.stretch > 60 * 60e3) { reminderClock.stretch = now; remind('Stand up and stretch a bit~'); return; }
    if (r.meals) {
      const d = new Date();
      const hm = d.getHours() * 60 + d.getMinutes();
      const slot = hm >= 12 * 60 && hm < 12 * 60 + 30 ? 'lunch' : hm >= 18 * 60 + 30 && hm < 19 * 60 ? 'dinner' : null;
      const key = slot && `${d.toDateString()} ${slot}`;
      if (slot && reminderClock.meal !== key) { reminderClock.meal = key; startMeal(); }
    }
  }, 20e3);

  /* ---------- petting hand ---------- */
  function startHand() {
    if (pet.state === 'peek') leavePeek();
    hand = { since: performance.now() };
    say('🖐️ Rub my head~', 2);
  }
  function endHand() {
    hand = null; pet.headTilt = 0; pet.squash = 0;
    if (pet.state === 'pet' || pet.state === 'squash') setState('idle');
    document.body.classList.remove('hand');
  }

  /* ---------- behaviour ---------- */
  function think(dt) {
    const oneShot = look.duration(pet.state);
    switch (pet.state) {
      case 'idle':
      case 'type': {
        if (settings.sleepWhenAway && userIdle >= AWAY_SECONDS) { goToSleep(true); break; }
        if (pet.meal) break;
        const wantType = !settings.quiet && (settings.typeAlong === 'always'
          || (settings.typeAlong === 'active' && time - typing.last < 1.65));
        if (!pet.ball && onGround() && wantType !== (pet.state === 'type')) { setState(wantType ? 'type' : (!settings.quiet && look.hasHands && pet.t>3 ? 'stretch':'idle')); break; }
        if (pet.state === 'type' || hand || settings.quiet || Radial.isOpen()) break;
        // look back at the mouse when it goes behind
        const dx = mouse.x - pet.x;
        if (!pet.ball && Math.abs(dx) > 80 && Math.abs(dx) < 500 && Math.sign(dx) !== pet.facing && Math.abs(mouse.y - pet.y) < 400 && !hasViews()) {
          lookBack += dt;
          if (lookBack > 0.7) { lookBack = 0; setState('turn'); break; }
        } else lookBack = 0;
        if (time<avoidUntil && !settings.stayPut && Math.abs(mouse.x-pet.x)<140) {
          const [lo,hi]=bounds();pet.targetX=Math.max(lo,Math.min(hi,pet.x+(mouse.x>pet.x?-115:115)));setState('walk');break;
        }
        if (settings.explore && !settings.stayPut && !pet.perch && time>nextExplore && !home) {
          nextExplore=time+600;desk.explore?.();break;
        }
        if (dancing() || pastime(dt) || home) break;
        if (!helpers.family.mode && settings.bond>=10 && time>=nextAffection && time-lastTouch<90) {
          nextAffection=time+240; say('♥');helpers.family.start('hug');
        }
        if (time-lastTouch>360 && userIdle<60 && !settings.stayPut && settings.activity>0) {
          lastTouch=time; flyNote('♥');setState('tilt');break;
        }
        if (pet.t > nextIdleThink) {
          nextIdleThink = (3 + Math.random() * 7) / Math.max(0.3, activity());
          pet.t = 0;
          if (pet.ball) { if (!settings.stayPut && Math.random() < 0.5) wander(); break; }
          const roll = Math.random();
          if (roll < 0.08) { setState('tilt'); break; }
          if (!look.hasHands && roll < 0.08 + 0.03 * activity()) { setState('sing'); Sound.play('sing'); break; }
          if (settings.stayPut) break;
          const target = Math.random() < (JUMP_CHANCE[settings.windowJumps] || 0) ? findJumpTarget() : null;
          if (target) { jumpTo(target); break; }
          if (pet.perch && Math.random() < 0.08) { jumpDown(); break; }
          if (Math.random() < 0.02 * activity()) { startFly(); break; }
          if (Math.random() < 0.6) wander();
        }
        break;
      }
      case 'prepare': if (pet.t>=0.15) launch(pet.launchGoal.tx,pet.launchGoal.ty); break;
      case 'climb': {
        const a=pet.climb, w=perchById(a.id);
        if(!w){pet.vx=pet.vy=0;setState('fall');break;}
        const u=Math.min(1,pet.t/1.55);
        const seg=w.segs.find(([l,r])=>a.x>=l && a.x<=r) || w.segs[0];
        if(!seg){pet.vx=pet.vy=0;setState('fall');break;}
        const x=Math.min(seg[1],Math.max(seg[0],a.x));
        pet.x=a.fromX+(x-a.fromX)*Math.min(1,u*3);
        pet.y=a.fromY+(w.y-a.fromY)*(u-Math.sin(12*Math.PI*u)/(12*Math.PI));
        if(u>=1){sitOn(w);setState('land');}
        break;
      }
      case 'windowPeek': if(!pet.perch || pet.t>3.5)setState('idle');break;
      case 'stretch': if(pet.t>=1.25)setState('idle');break;
      case 'clean': case 'fish':
        if(pet.t>4)setState('idle');
        else if(pet.state==='clean' && Math.floor(pet.t*6)!==Math.floor((pet.t-dt)*6)) world.floatText('✦',pet.x+pet.facing*40*scale,pet.y-55*scale);
        break;
      case 'walk': {
        const dir = Math.sign(pet.targetX - pet.x);
        pet.facing = dir || pet.facing;
        const distance = Math.abs(pet.targetX - pet.x);
        const ease = Math.min(1, 0.35 + pet.t * 4, 0.35 + distance / (14 * scale));
        const step = look.walkSpeed * scale * (pet.ball ? 1.3 : ease) * dt;
        const travelled = Math.min(distance, step);
        pet.strideDistance += travelled / scale;
        pet.x += dir * travelled;
        if (pet.ball) rollAngle += dir * travelled / halfW();
        if (distance <= step) {
          pet.x = pet.targetX;
          if (pet.lap && pet.lap.length) {
            pet.targetX = pet.lap.shift();
            if (hasViews() && !pet.ball) setState('turn');
            break;
          }
          pet.lap = null;
          setState('idle');
          if (!pet.perch) desk.saveX(pet.x);
        }
        break;
      }
      case 'edgewalk': {
        const travelled = look.walkSpeed * 1.5 * dt;
        pet.strideDistance += travelled;
        pet.edge.s += travelled * scale;
        if (pet.edge.s >= pet.edge.end) {
          const p = edgePose(pet.edge.end);
          pet.edge = null; pet.x = p.x; pet.y = info.screen.floor; setState('happy'); say('Back home!');
        }
        break;
      }
      case 'fly': {
        const f = pet.fly; const t = pet.t;
        const [lo, hi] = screenLR();
        pet.x = Math.max(lo, Math.min(hi, f.x0 + 180 * Math.sin(t * 0.9)));
        const lift = Math.min(1, t / 0.8) * (130 + 60 * Math.sin(t * 1.7));
        pet.y = Math.max(info.screen.top + petH() + 30, f.y0 - lift);
        pet.facing = Math.cos(t * 0.9) >= 0 ? 1 : -1;
        if (Math.floor(t / 0.45) !== Math.floor((t - dt) / 0.45)) Sound.play('flap');
        if (t > 7) { pet.fly = null; pet.vx = 0; pet.vy = 0; setState('fall'); }
        break;
      }
      case 'fall':
      case 'jump': {
        const prevY = pet.y;
        pet.vy += GRAVITY * dt;
        if (pet.ball) rollAngle += pet.vx*dt/halfW();
        pet.x += pet.vx * dt; pet.y += pet.vy * dt;
        const [lo, hi] = screenLR();
        if (pet.x < lo) { pet.x = lo; pet.vx = Math.abs(pet.vx) * 0.5; }
        if (pet.x > hi) { pet.x = hi; pet.vx = -Math.abs(pet.vx) * 0.5; }
        if (pet.vy > 0) {
          for (const p of perches) {
            if (prevY <= p.y && pet.y >= p.y && p.segs.some(([s, e]) => pet.x >= s + 10 && pet.x <= e - 10)) {
              sitOn(p);
              landed(pet.vy);
              return;
            }
          }
        }
        if (pet.y >= info.screen.floor) {
          pet.y = info.screen.floor;
          pet.perch = null;
          landed(pet.vy);
          desk.saveX(pet.x);
        }
        break;
      }
      case 'peek': {
        const edgeX = pet.peek.side < 0 ? info.screen.left : info.screen.right;
        const near = Math.hypot(mouse.x - edgeX, mouse.y - pet.y) < 160;
        const want = near ? 0.58 : 0.4;
        pet.peek.amount += (want - pet.peek.amount) * Math.min(1, dt * 6);
        break;
      }
      case 'pet': if (rubbing <= 0) setState('idle'); break;
      case 'sleep': {
        if (napLength && settings.sleepWhenAway && userIdle >= AWAY_SECONDS) {
          napLength = 0; pet.autoSleep = true;
        }
        if (napLength && pet.t >= napLength) { setState('stretch'); break; }
        // Start a soft snore as the sleeping pose begins to inhale.
        const breath = t => Math.floor((t*1.6 + Math.PI/2)/(2*Math.PI));
        if (!settings.quiet && pet.t > 1 && breath(time) !== breath(time-dt)) Sound.play('snore');
        break;
      }
      case 'read': if (pet.t >= 12) setState('idle'); break;
      case 'sing': if (pet.t > 5.5) setState('idle'); break;
      case 'morph':
        if (pet.t >= MORPH_DURATION / 2 && pet.t - dt < MORPH_DURATION / 2) {
          if (look.morphFrom === previousForm.name) Sound.play('morph');
          else puff(pet.y - (look.ballSize / 2 + 26) * scale);
        }
        if (pet.t >= MORPH_DURATION) setState('idle');
        break;
      case 'land':
        if (oneShot && pet.t >= oneShot) {
          setState(pet.impact != null && pet.impact <= 900 ? 'turn' : look.after('land'));
        }
        break;
      case 'turn':
        if (pet.t >= 0.35 && !pet.turned) { pet.turned = true; pet.facing = -pet.facing; }
        if (pet.t >= 0.7) setState(pet.lap ? 'walk' : 'idle');
        break;
      case 'curl': if (pet.t >= 0.6) { pet.ball = true; setState('idle'); say('Boing~', 1); } break;
      default:
        if (oneShot && pet.t >= oneShot) setState(look.after(pet.state));
        break;
    }
  }

  function landed(vy) {
    const hard = vy > 900;
    if (vy>580 && !settings.quiet) {
      for (const dir of [-1,1]) puffs.push({x:pet.x+dir*halfW()*0.45,y:pet.y-3,vx:dir*90,vy:-27,r:2,life:0.22});
    }
    if (pet.fromDrag && look.hasPickup && !pet.ball) pet.impact = Math.max(0, vy);
    pet.vx = 0; pet.vy = 0;
    if (hard) {
      setState(pet.ball ? 'idle' : 'land'); Sound.play('land');
      helpers.list().forEach((h) => { if (h.state === 'idle') { h.state = 'dizzy'; h.t = 0; } });
    } else if (pet.impact != null) setState('land');
    else if (pet.fromDrag && !pet.ball) setState('turn');
    else setState(pet.perch && !pet.ball ? 'happy' : 'idle');
    pet.fromDrag = false;
  }

  // keep a perched pet on its window: follow it, fall if it goes away
  function followWindow() {
    if (!pet.perch || BUSY.includes(pet.state) || pet.state === 'drag') return;
    const p = perchById(pet.perch.id);
    if (p && p.x !== pet.perch.wx) {
      const dx=p.x-pet.perch.wx;
      pet.x += dx; pet.perch.wx = p.x;
      if (pet.state==='walk') pet.targetX += dx;
      head.vr -= Math.max(-1.5,Math.min(1.5,dx*0.045))*pet.facing;
      head.ve += Math.max(-1.8,Math.min(1.8,dx*0.05))*pet.facing;
    }
    if (!p || !currentSeg()) {
      pet.perch = null;
      if (pet.state === 'sleep') pet.autoSleep = false;
      setState('fall');
      say('Whoa!', 1.2);
      return;
    }
    pet.y = p.y;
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
  function nearPet(x, y, pad = 0) {
    return Math.abs(x - pet.x) < halfW() + pad && y < pet.y + pad && y > pet.y - petH() - pad;
  }
  function refreshHover() {
    if (press) return;
    const roomHit = home && home.hit(mouse.x,mouse.y);
    mouse.over = !!roomHit || (alphaAt(mouse.x, mouse.y) &&
      (!home || nearPet(mouse.x,mouse.y,6) || helpers.at(mouse.x,mouse.y) || pet.state==='peek'));
    const handNear = !!hand && nearPet(mouse.x, mouse.y, 30);
    document.body.classList.toggle('over', mouse.over && !hand);
    document.body.classList.toggle('hand', handNear);
    setCapture(!!(mouse.over || Radial.isOpen() || helpers.isAiming() || handNear));
  }

  document.addEventListener('mousemove', (e) => {
    const dx = e.clientX - mouse.x; const dy = e.clientY - mouse.y;
    mouse.x = e.clientX; mouse.y = e.clientY;
    const now = performance.now();
    const speed = Math.hypot(dx,dy)/Math.max(8,now-mouse.movedAt);
    mouse.movedAt = now;
    if (look && !press && !hand && !home && !settings.stayPut && !settings.quiet && !Radial.isOpen()
        && pet.state==='idle' && !pet.perch && !pet.meal && time>chaseAfter && speed>1.1
        && Math.abs(mouse.y-pet.y)<170 && Math.abs(mouse.x-pet.x)<320 && Math.abs(mouse.x-pet.x)>65) {
      const [lo,hi]=bounds();
      pet.targetX=Math.max(lo,Math.min(hi,mouse.x));
      chaseAfter=time+12; setState('walk');
    }
    if (press) {
      if (press.newScreen) { press.newScreen = false; press.samples = []; } // or it looks like a mighty throw
      press.samples.push({ x: mouse.x, y: mouse.y, t: performance.now() });
      if (press.samples.length > 6) press.samples.shift();
      const mx = mouse.x - press.x; const my = mouse.y - press.y;
      if (press.hand && !press.dragging) {
        // petting hand: push down to squash, sideways to tilt the head, up to lift
        if (my < -40) { startDrag(); return; }
        pet.squash = Math.max(0, Math.min(1, my / 60));
        pet.headTilt = Math.max(-0.45, Math.min(0.45, (mx / 120) * 0.45)) * pet.facing;
        if (canAct() || pet.state === 'squash' || pet.state === 'pet') setState(pet.squash > 0.05 ? 'squash' : 'idle');
        return;
      }
      if (!press.dragging && Math.hypot(mx, my) > 5) startDrag();
      if (press.dragging) {
        if (press.target) helpers.dragTo(press.target, mouse.x, mouse.y);
        else {
          followGrip();
          if (mouse.x < 0 || mouse.y < 0 || mouse.x >= window.innerWidth || mouse.y >= window.innerHeight) desk.crossTo(mouse.x, mouse.y);
        }
      }
      return;
    }
    refreshHover();
    // rubbing over the pet: with the hand it gets hearts; without, it gets happy
    const overPet = mouse.over || (hand && nearPet(mouse.x, mouse.y, 10));
    if (overPet && !['sleep', 'peek', 'drag', 'yawn'].includes(pet.state) && !pet.ball && !BUSY.includes(pet.state)) {
      const onHead = mouse.y < pet.y - petH() * 0.55;
      rub += Math.hypot(dx, dy);
      if (hand && onHead && rub > 120) {
        rub = 0; rubbing = 0.8; bond();
        if (pet.state !== 'pet' && (canAct() || pet.state === 'pet')) setState('pet');
        if (Math.random() < 0.5) floats.push({ text: '♥', x: pet.x + (Math.random() - 0.5) * halfW(), y: pet.y - petH(), vy: -50, life: 1, size: 14, color: '#E86A8A' });
      } else if (!hand && rub > RUB_DISTANCE && pet.state !== 'happy') {
        rub = 0; setState('happy'); say('♥'); Sound.play('happy');
      }
    }
  });

  function followGrip() {
    // Ease from the point grabbed to the hanging pose, even if the hand stops.
    const u = press.easeGrip ? Math.min(1, pet.t / 0.18) : 1;
    const rest = (1 - u) ** 3;
    pet.x = mouse.x + press.offX * rest;
    pet.y = mouse.y + press.offY * rest + petH() * (pet.ball ? 0.5 : 0.95) * (1 - rest);
  }

  function startDrag() {
    press.dragging = true;
    clearTimeout(pendingClick); pendingClick = null;
    document.body.classList.add('dragging');
    if (press.target) { helpers.grab(press.target); return; }
    if (pet.state === 'sleep') say('Hey!');
    reset();
    pet.meal = null; pet.autoSleep = false; pet.squash = 0; pet.headTilt = 0;
    // picked up by the scruff: hang just below the mouse
    press.easeGrip = look.hasPickup && !pet.ball;
    pet.fromDrag = false;
    press.swingX = mouse.x;
    pet.swing = 0; pet.swingV = 0;
    setState('drag');
    followGrip();
    Sound.play('lift');
  }

  canvas.addEventListener('mousedown', (e) => {
    if (Radial.isOpen()) return;
    const aiming = helpers.isAiming();
    if (aiming) {
      if (e.button === 0) helpers.fire(aiming); else { aiming.state = 'idle'; aiming.t = 0; }
      refreshHover();
      return;
    }
    if (e.button === 1) { runAction('hand'); return; } // middle click: petting hand
    if (e.button !== 0) return;
    const h = helpers.at(e.clientX, e.clientY);
    const roomAction = home?.hit(e.clientX,e.clientY);
    if (roomAction && !h && !nearPet(e.clientX,e.clientY)) { useRoom(roomAction); return; }
    const onPet = !h && (mouse.over || (hand && nearPet(e.clientX, e.clientY, 10)));
    if (!h && !onPet) return;
    press = {
      x: e.clientX, y: e.clientY, offX: pet.x - e.clientX, offY: pet.y - e.clientY,
      dragging: false, samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }],
      target: h, hand: !h && !!hand,
    };
    setCapture(true);
  });

  function onSingleClick(target) {
    if (target) { helpers.click(target); return; }
    Sound.play('click'); bond();
    if (pet.state === 'peek') { leavePeek(); say('Found me!'); return; }
    if (pet.state === 'edgewalk') { stopEdgeWalk(); return; }
    if (pet.state === 'sleep' || pet.state === 'yawn') { wake(); return; }
    if (BUSY.includes(pet.state)) return;
    if (pet.ball) { pet.vy = -420; pet.vx = 0; setState('jump'); say('Boing!', 1.2); return; }
    if (pet.meal) return;
    setState('happy');
    say(pickLine());
  }
  function onDoubleClick(target) {
    if (target) { if (!helpers.burst(target)) helpers.click(target); return; }
    if (hand) { endHand(); return; }
    if (pet.state === 'peek') { leavePeek(); return; }
    if (pet.ball) { uncurl(); return; }
    const next = nextForm();
    if (next) morph(next);
    else { setState('happy'); say('♪'); }
  }
  function handleClick(target) {
    if (pendingClick) { clearTimeout(pendingClick); pendingClick = null; onDoubleClick(target); }
    else pendingClick = setTimeout(() => { pendingClick = null; onSingleClick(target); }, DOUBLE_CLICK_MS);
  }

  function release() {
    const p = press; press = null;
    document.body.classList.remove('dragging');
    if (p.hand && !p.dragging) {
      // let go after squashing: bounce back (and a helper pops out)
      if (pet.squash > 0.6) {
        setState('land'); Sound.play('land');
        if ((settings.helpers ?? 3) > 0 && helpers.count() < helpers.MAX) helpers.setTarget(Math.max(helpers.target, helpers.count() + 1));
      } else if (Math.abs(pet.headTilt) > 0.15) { setState('happy'); Sound.play('click'); }
      else if (pet.squash < 0.05) handleClick(p.target);
      else setState('idle');
      pet.squash = 0; pet.headTilt = 0;
      return;
    }
    if (!p.dragging) { handleClick(p.target); return; }
    // throw velocity from the last few mouse samples
    // (a mouse that stopped before letting go means a gentle drop, not a throw)
    const a = p.samples[0]; const b = p.samples[p.samples.length - 1];
    const dt = Math.max((b.t - a.t) / 1000, 0.016);
    const still = performance.now() - b.t > 80;
    const vx = still ? 0 : Math.max(-2500, Math.min(2500, (b.x - a.x) / dt));
    const vy = still ? 0 : Math.max(-2500, Math.min(2500, (b.y - a.y) / dt));
    if (p.target) { helpers.release(p.target, vx, vy); return; }
    if (Math.hypot(vx,vy)>1000 || shake>2.6) {
      if (time-lastThrow<12) {avoidUntil=time+9; say('A little gentler?');}
      lastThrow=time;
      if(shake>2.6)tumble=0.52;
    }
    shake=0;
    pet.vx = vx; pet.vy = vy;
    pet.swing = 0; pet.swingV = 0;
    const gentle = Math.hypot(vx, vy) < 300;
    // let go at the screen's side: hide there with just the head showing
    if (gentle && !pet.ball && (mouse.x <= info.screen.left + 30 || mouse.x >= info.screen.right - 30)) {
      enterPeek(mouse.x < (info.screen.left + info.screen.right) / 2 ? -1 : 1, pet.y - petH() * 0.5);
      return;
    }
    // put down gently near a window's top edge: sit on it
    if (gentle) {
      for (const w of perches) {
        if (pet.y > w.y - 60 && pet.y < w.y + 30 && w.segs.some(([s, e]) => pet.x >= s + 10 && pet.x <= e - 10)) {
          sitOn(w);
          pet.fromDrag = true;
          landed(0);
          return;
        }
      }
    }
    if (Math.abs(pet.vx) > 1500) { say('Wheee!'); Sound.play('whee'); }
    pet.fromDrag = true;
    setState('fall');
  }
  document.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || !press) return;
    release();
    refreshHover();
  });

  /* ---------- right-click menus ---------- */
  // a picture of the pet for the menu; none for pets that aren't single pictures
  function art(pose) {
    const d = info.pet.def;
    if (d.type !== 'image') return null;
    return info.pet.baseUrl + ((d.images || {})[pose] || d.image);
  }
  function helperArt() {
    const custom = info.pet.def.helper?.image;
    if (custom) return info.pet.baseUrl + custom;
    if (look.helperFrame) return look.helperFrame(pet.ball ? 'ball' : 'idle', 0).src;
    const c = info.pet.def.colors || {};
    const line = c.outline || '#3B2A1E'; const dot = (x) => `<circle cx="${x}" cy="23" r="5" fill="#fff"/><circle cx="${x}" cy="23" r="2.5" fill="${line}"/>`;
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><g fill="${c.helper || c.body || '#FFF1DC'}" stroke="${line}" stroke-width="2"><circle cx="14" cy="11" r="5"/><circle cx="30" cy="11" r="5"/><circle cx="22" cy="24" r="15"/>${dot(16)}${dot(28)}</g></svg>`)}`;
  }
  function petMenuItems() {
    const next = nextForm();
    const items = [];
    items.push(pet.state === 'sleep' ? { icon: '☀️', img: art('idle'), label: 'Wake up', action: () => runAction('wake') }
      : { icon: '💤', img: art('sleep'), low: true, label: 'Sleep', action: () => runAction('sleep') });
    if (next) items.push({ icon: '✨', img: info.formArt[next], label: `Be ${next.replace(/-.*/, '')}`, hint: 'double-click', action: () => runAction('morph', next) });
    items.push({ icon: '🖐️', img: art('happy'), label: hand ? 'Hand away' : 'Pet her', hint: 'middle-click', action: () => runAction('hand') });
    items.push({
      icon: '🎬',
      img: art('walk'),
      label: 'Actions',
      sub: [
        { icon: '😊', img: art('happy'), label: 'Be happy', action: () => runAction('hello') },
        { icon: '🙃', img: art('idle'), label: 'Tilt head', action: () => runAction('tilt') },
        { icon:'🍚',img:art('happy'),label:'Choose food',action:()=>Radial.open(pet.x,pet.y-petH()*0.55, Object.entries(Kitchen.meals).map(([id,[label,icon]])=>({icon,label,action:()=>runAction('eat',id)})),{onClose:refreshHover}) },
        ...Object.entries({fish:'Go fishing',clean:'Clean screen',plane:'Paper plane',climb:'Climb',windowPeek:'Peekaboo'}).map(([key,label],i)=>({icon:['🎣','🧽','✈️','🧗','🙈'][i],label,action:()=>runAction(key)})),
        ...(look.hasHands ? [{ icon: '📖', label: 'Read a book', action: () => runAction('read') }] : []),
        { icon: '🎤', img: art('happy'), label: 'Sing', action: () => runAction('sing') },
        { icon: '🪽', img: art('drag'), label: 'Fly', action: () => runAction('fly') },
        { icon: '🧭', img: art('walk'), label: 'Walk round', action: () => runAction('edgewalk') },
        pet.perch ? { icon: '⬇️', img: art('idle'), label: 'Jump down', action: () => runAction('jumpDown') }
          : { icon: '🪟', img: art('idle'), label: 'Onto window', disabled: !findJumpTarget(), action: () => runAction('jumpUp') },
        { icon: '🙈', img: art('drag'), label: 'Hide at edge', action: () => runAction('peek') },
        { icon: '⌨️', img: art('idle'), label: settings.typeAlong === 'always' ? 'Put away' : settings.typeAlong === 'active' ? 'Keyboard' : 'Type along', action: () => runAction('type') },
      ],
    });
    items.push({
      icon: '',
      img: helperArt(),
      label: 'Helpers',
      sub: [
        ...Object.entries({hug:'Group hug',parade:'Follow me',pairs:'Hold hands',hide:'Hide & seek',play:'Chase',ride:'Piggyback',dance:'Dance',tower:'Tower',slide:'Ear slide',football:'Football',pile:'Nap pile'}).map(([key,label]) => ({
          icon: {hug:'♥️',parade:'🐾',pairs:'🤝',hide:'🙈',play:'🎾',ride:'🪽',dance:'🎵',tower:'🗼',slide:'🛝',football:'⚽',pile:'💤'}[key],
          img: helperArt(), label, action: () => group(key),
        })),
        { icon: '➕', img: helperArt(), label: 'Send one out', disabled: helpers.count() >= helpers.MAX, action: () => runAction('helperOut') },
        { icon: '↩️', img: helperArt(), label: 'Call all back', disabled: helpers.count() === 0, action: () => runAction('helpersBack') },
      ],
    });
    items.push(pet.ball ? { icon: '🐾', img: art('idle'), label: 'Unfold', action: () => runAction('unball') }
      : { icon: '', img: art('ball'), label: 'Ball form', action: () => runAction('ball') });
    items.push({
      icon: '💬',
      img: art('idle'),
      label: 'More',
      sub: [
        { icon:'🎒',label:'Pocket',action:()=>desk.openPanel('pocket') },
        { icon: '🏠', img: art('sleep'), label: home ? 'Pack up' : 'Little house', action: () => runAction('home') },
        { icon: '📅', label: 'Calendar', action: () => desk.openPanel('calendar') },
        { icon: '📝', img: art('idle'), label: 'Notes', action: () => desk.openPanel('notes') },
        { icon: '🔍', img: art('walk'), label: 'Find files', action: () => { desk.openPanel('finder'); runAction('found', 'Let me look~'); } },
        { icon: settings.quiet ? '🔔' : '🤫', img: art('sleep'), low: true, label: settings.quiet ? 'End quiet' : 'Quiet mode', action: () => desk.setQuiet(!settings.quiet) },
        { icon: '⚙️', img: art('idle'), label: 'Settings', action: () => desk.openPanel('settings') },
        { icon: '📋', img: art('happy'), label: 'Full menu', action: () => desk.openMenu({ state: pet.state, onWindow: !!pet.perch, canJumpUp: !!findJumpTarget() }) },
      ],
    });
    return items;
  }
  function helperMenuItems(h) {
    const items = [
      { icon: '♥️', label: h.trait, action: () => helpers.click(h) },
      { icon: '⚪', label: h.curl>0 ? 'Unfold' : 'Roll up', disabled: pet.ball || !look.helperFrame, action: () => helpers.toggleBall(h) },
      { icon: '↩️', label: 'Call back', action: () => { helpers.recall(h); helpers.setTarget(Math.max(0, helpers.target - h.level)); } },
      { icon: '🎯', label: 'Slingshot', action: () => { helpers.aim(h); setCapture(true); say('Aim and click!', 1.5); } },
      { icon: '🤧', label: 'Sneeze', action: () => helpers.sneeze(h) },
    ];
    if (h.level > 1) items.push({ icon: '💥', label: 'Burst', action: () => helpers.burst(h) });
    items.push({ icon: '⏪', label: 'All back', action: () => runAction('helpersBack') });
    return items;
  }
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (Radial.isOpen()) return;
    const h = helpers.at(e.clientX, e.clientY);
    if (h) { Radial.open(h.x, h.y - 20, helperMenuItems(h), { onClose: refreshHover }); setCapture(true); return; }
    if (!mouse.over && !(hand && nearPet(e.clientX, e.clientY))) return;
    if (pet.state === 'walk') { pet.lap = null; setState('idle'); }
    Radial.open(pet.x, pet.y - petH() * 0.55, petMenuItems(), { onClose: refreshHover });
    setCapture(true);
  });

  // Ctrl + scroll (or a trackpad pinch) on the pet changes its size
  canvas.addEventListener('wheel', (e) => {
    if (mouse.over && e.altKey && !e.ctrlKey && info?.pet.def.views && e.deltaY) {
      e.preventDefault();
      if (time >= viewUntil) {
        viewIndex = pet.facing > 0 ? 2 : 8;
        viewScroll = 0;
      }
      viewScroll += e.deltaY;
      if (time >= viewUntil || Math.abs(viewScroll) >= 40) {
        viewIndex = (viewIndex + Math.sign(viewScroll) + 9) % 9;
        viewScroll = 0;
      }
      viewUntil = time + 2;
      return;
    }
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
    if (time>=nextClock) {
      nextClock=time+30;
      const hour=new Date().getHours();
      if (!night && hour>=23 && !settings.bedtime && !settings.quiet && pet.state==='idle') say('Getting late… time to rest?',4);
      night=hour>=23 || hour<6;
    }
    if (!pet.ball) rollAngle=0;
    else if (!['walk','jump','fall'].includes(pet.state)) {
      rollAngle=Math.atan2(Math.sin(rollAngle),Math.cos(rollAngle))*Math.exp(-10*dt);
    }
    pet.t += dt;
    rubbing -= dt;
    think(dt);
    followWindow();
    updateMeal(dt);
    helpers.update(dt);
    const airborne = BUSY.includes(pet.state) || pet.state === 'drag';
    if (!airborne && !onGround()) {
      if (pet.y < groundY()) setState('fall'); else pet.y = groundY();
    }
    // the pendulum swing while held by the scruff
    if (pet.state === 'drag' && press && dt > 0) {
      if (press.easeGrip) followGrip();
      // Sample the hand once per frame, regardless of mouse event frequency.
      const target = Math.max(-0.65, Math.min(0.65, (mouse.x - press.swingX) / (dt * scale * 1500)));
      shake=Math.max(0,shake-dt*1.1)+Math.abs(target-(press.lastSwing || 0));
      press.lastSwing=target;
      press.swingX = mouse.x;
      for (let left = dt; left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        pet.swingV += ((target - pet.swing) * 100 - 11 * pet.swingV) * h;
        pet.swing += pet.swingV * h;
      }
    }

    blink.next -= dt;
    // React during the double-click window without triggering a single-click action.
    const pressed = press && !press.target && !press.dragging && !press.hand && !pet.ball
      && (pet.state === 'idle' || pet.state === 'walk');
    pressDepth += ((pressed ? 1 : 0) - pressDepth) * (1 - Math.exp(-28 * dt));
    if (blink.next <= 0) { blink.until = time + 0.18; blink.next = 2.5 + Math.random() * 4; }
    updateGaze(dt);

    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (home) home.draw(ctx,settings.quiet ? 0 : time,mouse);
    helpers.draw(ctx,dpr,time,true);
    // things behind the pet
    cushionK += ((pet.state === 'sleep' && !pet.ball ? 1 : 0) - cushionK) * Math.min(1, dt * 4);
    if (!['peek', 'edgewalk'].includes(pet.state)) {
      Props.shadow(ctx, pet.x, groundY(), halfW() * 0.78, Math.max(0, groundY() - pet.y) / scale);
    }
    if (cushionK > 0.02) Props.cushion(ctx, pet.x, pet.y, look.size.w * scale, cushionK);
    if (pet.state === 'fly') Props.wings(ctx, pet.x, pet.y - petH() * 0.43, scale*1.26, Math.sin(pet.t * 14));

    let headX = pet.x; let headY = pet.y - petH();
    if (pet.meal) pet.meal.offset = (pet.meal.x - pet.x) / scale;
    const hands = typing.taps.map(t => Math.max(0, 1 - (time - t) / 0.16));
    const lit = typing.keys.filter((_, i) => hands[i] > 0.12);
    const dancePose = dancing() && pet.state === 'idle' && !pet.ball && look.hasHands;
    const p = {
      rig:advanceRig(dt,time,dancePose ? 'dance' : pet.state,head,pet.vy,Math.max(...hands)),
      pointer:{x:(mouse.x-pet.x)/scale,y:(mouse.y-pet.y)/scale},
      hands, lit, keys: typing.keys, meal: pet.meal,
      state: dancePose ? 'dance' : pet.state === 'peek' ? 'idle' : pet.state === 'edgewalk' ? 'walk' : pet.state,
      t: pet.state === 'edgewalk' ? time : pet.t,
      strideDistance: pet.strideDistance,
      vx: pet.vx, vy: pet.vy, fromDrag: pet.fromDrag, impact: pet.impact,
      swing: pet.swing, swingV: pet.swingV,
      manualView: time < viewUntil,
      time, facing: pet.facing, gaze: eyes, turn: head, roll: head.roll,
      view: time < viewUntil ? viewIndex : lookView(),
      lean: (head.x * pet.facing - LEVELS[lookLevel + 2]) * 1.5,
      ear: head.ear + 0.012 * Math.sin(time * 1.7) + (time - earFlick < 0.5 ? 0.07 * Math.sin((time - earFlick) * 25) * (1 - (time - earFlick) * 2) : 0),
      open: Math.min(time<correctionUntil?0.38:1, Math.abs(time - (blink.until - 0.09)) / 0.09),
      blink: time < blink.until, squash: pet.squash, headTilt: pet.headTilt,
    };
    ctx.save();
    if (pet.state === 'peek') {
      // lie sideways against the edge so only the head pokes out
      const { side, amount } = pet.peek;
      const h = petH();
      const feetX = side < 0 ? info.screen.left - h * (1 - amount) : info.screen.right + h * (1 - amount);
      ctx.translate(feetX, pet.y);
      ctx.rotate(side < 0 ? Math.PI / 2 : -Math.PI / 2);
      headX = side < 0 ? info.screen.left + h * amount * 0.5 : info.screen.right - h * amount * 0.5;
      headY = pet.y - 40;
    } else if (pet.state === 'edgewalk') {
      const e = edgePose(pet.edge.s);
      ctx.translate(e.x, e.y); ctx.rotate(e.rot);
      p.facing = 1;
      headX = e.x + Math.sin(e.rot) * petH(); headY = e.y - Math.cos(e.rot) * petH();
    } else {
      ctx.translate(pet.x, pet.y);
      if (pet.state === 'drag' && !pet.ball) {
        const animated = look.hasPickup && !p.manualView;
        const h = petH() * (animated ? 0.95 : 1);
        ctx.translate(0, -h);
        ctx.rotate(pet.swing * (animated ? 0.35 : 1));
        ctx.translate(0, h);
      }
    }
    ctx.scale(scale, scale);
    if(pet.state==='prepare'){
      const dip=Math.sin(Math.PI*pet.t/0.15);ctx.scale(1+0.07*dip,1-0.13*dip);
    }
    if(pet.state==='windowPeek'){
      ctx.beginPath();ctx.rect(-petH(),-petH()*2,petH()*2,petH()*2);ctx.clip();
      ctx.translate(0,petH()/scale*0.68*Math.sin(Math.PI*pet.t/3.5)**0.6);
    }
    if(tumble>0 && pet.state==='fall'){
      tumble=Math.max(0,tumble-dt);const r=petH()/scale/2;
      ctx.translate(0,-r);ctx.rotate(2*Math.PI*(1-tumble/0.52));ctx.translate(0,r);
    }else tumble=0;
    if (pet.ball && rollAngle) {
      ctx.translate(0,-look.ballSize/2);ctx.rotate(rollAngle);ctx.translate(0,look.ballSize/2);
    }
    if (dancing() && pet.state==='idle') {
      ctx.translate(0,-7*Math.sin(time*7)**2);
      ctx.rotate(Math.sin(time*7)*0.11);
    }
    if (pressDepth > 0.001 && !BUSY.includes(pet.state)) ctx.scale(1 + 0.035 * pressDepth, 1 - 0.055 * pressDepth);
    if (pet.state === 'morph' && look.morphFrom === previousForm.name) {
      look.drawMorph(ctx, pet.t / MORPH_DURATION);
    } else if (pet.state === 'morph') {
      const progress = pet.t / MORPH_DURATION;
      const before = progress < 0.5;
      const form = before ? previousForm.look : look;
      ctx.translate(0, -26 * Math.sin(Math.PI * progress) ** 2);
      form.draw(ctx, { ...p, morphing: true, state: before ? 'curl' : 'uncurl', t: (before ? progress : progress - 0.5) * 1.2 });
    } else if (pet.ball || (pet.state === 'curl' && pet.t > 0.45 && !hasViews())) look.drawBall(ctx, p);
    else look.draw(ctx, p);
    if (look.hasHands && !pet.ball && ['idle','type','eat','sing','read'].includes(pet.state)) {
      const style = settings.outfit === 'auto' ? (night ? 'night' : settings.weather || 'plain') : settings.outfit;
      drawOutfit(ctx,style,info.pet.def.views.idle*info.pet.def.artScale,time);
    }
    ctx.restore();

    // things in front of the pet
    if (pet.meal && pet.meal.phase !== 'coming' && !(look.hasHands && pet.state === 'eat')) Props.plate(ctx, pet.meal.x, pet.meal.y, scale, pet.meal.full);
    if (pet.state === 'sing') {
      if (!look.hasHands) Props.mic(ctx, pet.x + pet.facing * halfW() * 0.45, pet.y - petH() * 0.42, scale, pet.facing * -0.3);
      if (Math.floor(time * 3) !== Math.floor((time - dt) * 3)) floats.push({ text: Math.random() < 0.5 ? '♪' : '♫', x: pet.x + pet.facing * halfW(), y: pet.y - petH() * 0.8, vy: -45, life: 1.4, size: 16 });
    }
    if(plane){
      plane.t+=dt;
      const u=Math.min(1,plane.t/1.25);
      const x=plane.x+((plane.receiver?.x??plane.tx)-plane.x)*u;
      const y=plane.y+((plane.receiver?.y??plane.ty)-30-plane.y)*u-90*4*u*(1-u);
      ctx.save();ctx.translate(x,y);ctx.rotate((u-0.5)*1.3);
      if(plane.tx<plane.x)ctx.scale(-1,1);
      ctx.fillStyle='#fffaf2';ctx.strokeStyle='#724d40';ctx.lineWidth=1.2;
      ctx.beginPath();ctx.moveTo(-14,-7);ctx.lineTo(16,0);ctx.lineTo(-11,8);ctx.lineTo(-5,1);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.moveTo(-5,1);ctx.lineTo(16,0);ctx.stroke();ctx.restore();
      if(u>=1){
        world.floatText(plane.text,x,y);
        if(plane.receiver && plane.text!=='♥'){plane.receiver.snack=2.6;plane.receiver.snackIcon=plane.text;}
        plane=null;
      }
    }
    if (pet.state === 'type' && !look.hasHands) {
      Props.keyboard(ctx, pet.x, pet.y + 2, scale, lit);
    }
    if (pet.state === 'pet' && !pet.ball && Math.floor(time*5)!==Math.floor((time-dt)*5)) {
      floats.push({text:'✦',x:pet.x+(Math.random()-0.5)*petH()*0.65,y:pet.y-petH()*0.76,vy:-36,life:0.7,size:13,color:'#ffc85a'});
    }
    if (pet.state === 'sleep') drawZzz(pet.ball ? pet.x + halfW() : pet.x + halfW() * 0.6, pet.y - petH() * 0.85);

    if(pet.state==='sleep' && !pet.ball && pet.t>1 && helpers.list().some(h=>h.state==='sleep')) {
      const w=halfW()*1.35;
      ctx.save();ctx.translate(pet.x,pet.y);ctx.scale(1,Math.min(1,pet.t-1));
      ctx.fillStyle='#8eb8b7';ctx.strokeStyle='#5a757d';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.roundRect(-w/2,-w*0.27,w,w*0.3,10);ctx.fill();ctx.stroke();
      ctx.fillStyle='#fff1da';ctx.fillRect(-w/2+4,-w*0.21,w-8,4*scale);ctx.restore();
    }
    helpers.draw(ctx, dpr, time);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPuffs(dt);
    drawFloats(dt);
    // pinned to-dos and countdowns float above the head
    if (pet.state !== 'peek' && pet.state !== 'edgewalk') {
      clouds.forEach((c,i)=>{
        const y=pet.y-petH()-46-i*30;
        Props.cloud(ctx,pet.x,y,c.text);
        if(c.kind==='focus' && c.duration){
          const progress=Math.min(1,Math.max(0,1-(c.until-Date.now())/c.duration));
          ctx.save();ctx.fillStyle='#ebd6bb';ctx.fillRect(pet.x-40,y+1,80,4);
          ctx.fillStyle='#4f9d8d';ctx.fillRect(pet.x-40,y+1,80*progress,4);ctx.restore();
        }
      });
    }
    if (hand && press && press.hand) Props.hand(ctx, mouse.x, mouse.y, true);
    else if (hand && nearPet(mouse.x, mouse.y, 30)) Props.hand(ctx, mouse.x, mouse.y, false);

    // the speech bubble follows the pet's head (above any clouds)
    bubble.style.left = `${Math.max(115,Math.min(innerWidth-115,headX))}px`;
    bubble.style.top = `${Math.max(reminding ? 175 : 60,headY - 14 - 30 * scale - clouds.length * 30)}px`;
    if (bubbleTimer > 0) {
      bubbleTimer -= dt;
      if (bubbleTimer <= 0) {
        reminding = false;
        bubble.classList.remove('show');
        if (queuedReminders.length) remind(queuedReminders.shift());
      }
    }

    refreshHover();
  }

  // Pets with "views" have a drawing for each side: pick the one for where the head points.
  const hasViews = () => !!info.pet.def.views;
  const LEVELS = [-0.85, -0.4, 0, 0.4, 0.85];
  function lookView() {
    if (!hasViews() || ['turn', 'sleep', 'yawn', 'peek', 'edgewalk', 'curl', 'uncurl'].includes(pet.state)) return null;
    // Keep one live face for small changes in attention. Turn the whole
    // body only at wide angles, through the intermediate three-quarter view.
    const x = head.x * pet.facing; const now = Math.sign(x) === Math.sign(lookLevel) ? Math.abs(lookLevel) : 0;
    const past = (edge, there) => Math.abs(x) > edge + (there ? -0.05 : 0.05); // no flickering at the edges
    const live = !pet.ball && look.hasHands;
    const target = (past(live ? 0.79 : 0.62, now===2) ? 2 : past(live ? 0.48 : 0.2, now>0) ? 1 : 0)*Math.sign(x);
    lookLevel += Math.sign(target-lookLevel);
    if (pet.state === 'walk' && !pet.ball) return null; // keep the stride forward while the eyes follow the cursor
    return [-2, 8, 0, 1, 2][lookLevel + 2];
  }

  // Follow the cursor while it's close and moving. Otherwise look somewhere and
  // hold it for a few seconds, like an animal: a quick turn, then still.
  function updateGaze(dt) {
    // the body turned round under the head, so the head keeps looking the same way
    if (head.facing !== pet.facing) {
      head.facing = pet.facing;
      for (const o of [head, eyes, aim]) o.x = -o.x;
      head.vx = -head.vx; head.roll = -head.roll; head.vr = -head.vr; head.ear = -head.ear; head.ve = -head.ve;
      glance.x = 0; glance.roll = 0;
    }
    const gx = mouse.x - pet.x; const gy = mouse.y - (pet.y - petH() * 0.6);
    const d = Math.hypot(gx, gy);
    let to = glance;
    if (Radial.isOpen()) {
      to = { x: 0, y: -0.8, roll: 0, head: 1 }; // up at the menu
      glance.next = 0;
    } else if (pet.state === 'idle' && dancing()) {
      to = { x: Math.sin(time*7)*0.35, y: -0.25, head: 1, roll: -0.13*Math.sin(time*7) };
    } else if (pet.state === 'read') {
      const line = (pet.t % 4) / 1.1;
      to = { x: line < 3 ? (line % 1 - 0.5)*0.84 : 0.32, y: 0.58 + 0.09*Math.floor(line), head: 1, roll: 0.045*Math.sin(pet.t*1.57) };
    } else if (pet.state==='type' && performance.now()-mouse.movedAt<500 && time-typing.last>0.32) {
      to={x:gx/(d+90)*pet.facing,y:gy/(d+90),roll:0.05,head:1};
    } else if (pet.state === 'type' || pet.state === 'eat') {
      const typingNow = pet.state === 'type';
      to = { x: typingNow ? (typing.side - 0.5) * 0.35 : 0.22,
        y: typingNow && time - typing.last > 0.7 ? 0 : 0.68, head: 1, roll: 0 };
    } else if (d < 700 && performance.now() - mouse.movedAt < 2500) {
      to = { x: (gx / (d + 90)) * pet.facing, y: gy / (d + 90), roll: 0, head: 1 };
      glance.next = 0;
    } else if (hasViews() && (pet.state === 'walk' || pet.state === 'turn')) {
      to = { x: 1, y: 0, roll: 0, head: 1 }; // where she's going
      glance.next = 0;
    } else if (settings.quiet) {
      Object.assign(glance, { x: 0, y: 0, roll: 0, next: 0 });
    } else if (time > glance.next) {
      const pick = Math.random();
      glance.head = pick < 0.25 ? 0 : 1; // sometimes only the eyes move
      glance.x = pick < 0.25 ? Math.random() * 2 - 1 : pick < 0.5 ? 0 : (pick < 0.75 ? 1 : -1) * (0.35 + Math.random() * 0.65);
      glance.y = Math.random() * 0.8 - 0.45;
      glance.roll = Math.random() < 0.35 ? (Math.random() < 0.5 ? -1 : 1) * (0.07 + Math.random() * 0.07) : 0;
      glance.next = time + 2 + Math.random() * 3.5;
      if (Math.random() < 0.25) earFlick = time;
    }
    const fast = 1 - Math.exp(-27 * dt);
    eyes.x += (to.x - eyes.x) * fast; eyes.y += (to.y - eyes.y) * fast;
    // small changes only move the eyes; the head follows once it's worth it
    const hx = to.head ? to.x : aim.x; const hy = to.head ? to.y : aim.y;
    if (Math.hypot(hx - aim.x, hy - aim.y) > 0.22) {
      if (Math.abs(hx - aim.x) > 0.8 && time > blink.until) { blink.until = time + 0.2; blink.next = 2.5 + Math.random() * 4; } // eyes close on a big turn
      aim.x = hx; aim.y = hy;
    }
    // springs: a soft start, a tiny overshoot, and the ears swing after the head
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      const dip = Math.min(0.35, Math.abs(head.vx) * 0.06); // the head dips a little halfway through a turn
      head.vx += ((aim.x - head.x) * 130 - head.vx * 17) * h; head.x += head.vx * h;
      head.vy += ((aim.y + dip - head.y) * 130 - head.vy * 17) * h; head.y += head.vy * h;
      head.vr += ((to.roll + aim.x * 0.03 - head.roll) * 70 - head.vr * 13) * h; head.roll += head.vr * h;
      head.ve += ((-head.vx * 0.018 - head.ear) * 160 - head.ve * 9) * h; head.ear += head.ve * h;
    }
  }

  function drawZzz(x, y) {
    const breath=0.5+0.5*Math.sin(time*1.6);
    ctx.save();
    ctx.strokeStyle='rgba(134,192,223,.74)';ctx.fillStyle='rgba(224,247,255,.43)';
    ctx.lineWidth=1.2;
    ctx.beginPath();ctx.arc(x,y+12,(3+6*breath)*scale,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const k = ((time * 0.6) + i / 3) % 1;
      Props.float(ctx, 'z', x + k * 18, y - k * 30, 14 + i * 2, Math.sin(Math.PI * k));
    }
  }
  function drawPuffs(dt) {
    if (!puffs.length) return;
    ctx.save();
    for (const p of puffs) {
      const damping = Math.pow(0.92, dt * 60);
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= damping; p.vy *= damping; p.r += 30 * dt;
      ctx.globalAlpha = Math.max(0, p.life / 0.55) * 0.85;
      ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#D9CFC4'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    puffs = puffs.filter((p) => p.life > 0);
    ctx.restore();
  }
  function drawFloats(dt) {
    for (const f of floats) { f.life -= dt; f.y += f.vy * dt; Props.float(ctx, f.text, f.x, f.y, f.size, f.life, f.color); }
    floats = floats.filter((f) => f.life > 0);
  }

  // for tests and DevTools
  window.__deskdebug = {
    perches: () => perches,
    petName: () => info && info.pet.name,
    looking: () => ({ eyes: eyes.x * pet.facing, head: head.x * pet.facing }), // on screen: -1 left, 1 right
    jumpToWindow: (id) => { const p = perchById(id); if (p) jumpTo({ x: (p.segs[0][0] + p.segs[0][1]) / 2, y: p.y }); return !!p; },
    run: runAction,
    press: () => press && { ...press, samples: press.samples.length },
    helpers: () => helpers.list().map((h) => ({ id: h.id, state: h.state, x: Math.round(h.x), y: Math.round(h.y), level: h.level, on: h.on, carry: !!h.carry })),
    helperApi: helpers,
    menu: () => petMenuItems().map((i) => (i.sub ? `${i.label} ▸ [${i.sub.map((s) => s.label).join(', ')}]` : i.label)),
    state: () => ({ state: pet.state, dancing: dancing(), x: Math.round(pet.x), y: Math.round(pet.y), ball: pet.ball, meal: pet.meal && pet.meal.phase, hand: !!hand, cushion: +cushionK.toFixed(2), clouds: clouds.length }),
  };

  requestAnimationFrame(frame);
}());
