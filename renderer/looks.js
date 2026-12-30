// How a pet is drawn. Three kinds, picked by "type" in pets/<name>/pet.json:
//
//   "procedural" - drawn in code (the placeholder Mochi). No images needed.
//   "image"      - ONE picture of your character, plus optional extra pictures
//                  per pose ("images": { "sleep": "sleep.png", ... }) and
//                  optional separate head/body layers ("parts") so the head can
//                  tilt and follow the mouse on its own. The code squashes,
//                  bounces, tilts and flips the pictures for every action.
//   "sprites"    - full frame-by-frame animation: one sprite sheet per pose.
//
// Every look has the same interface:
//   size              -> { w, h } unscaled size of the character in px
//   duration(state)   -> seconds for one-shot poses (land, happy…), or null
//   draw(ctx, p)      -> draw with the feet at (0, 0)
//                        p = { state, t, time, facing, gaze, turn, roll, ear, open, blink, squash, headTilt }
//   drawBall(ctx, p)  -> draw the curled-up ball form, bottom at (0, 0)
//   ballSize          -> diameter of the ball form in px
//   ready             -> Promise that resolves once images are loaded

/* global window, Image, drawFace, drawActivity */
(function () {
  // poses that play once and then return to idle (seconds)
  const ONE_SHOT = {
    land: 0.5, happy: 0.8, surprise: 0.6, yawn: 2.2, tilt: 2.4, turn: 0.7, curl: 0.6, uncurl: 0.6,
  };
  // the pose that ends a one-shot, when it isn't 'idle'
  const AFTER = { yawn: 'sleep', curl: 'ball' };

  // Squash / stretch / hop / tilt for each pose. Used by "procedural" and "image".
  function motion(p, gait, height) {
    const { state, t, time } = p;
    const m = { sx: 1, sy: 1, dy: 0, rot: 0, headRot: 0 };
    switch (state) {
      case 'idle':
      case 'type': {
        m.sy = 1 + 0.012 * Math.sin(time * 2.4);
        m.sx = 1 - (m.sy - 1) * 0.5;
        if (state === 'type') m.dy = -Math.abs(Math.sin(time * 14)) * 1.5;
        break;
      }
      case 'walk': {
        if (gait) {
          const hop = gait === 'hop';
          const phase = t * Math.PI * (hop ? 2.25 : 2.7);
          const lift = Math.sin(phase) ** 2;
          const weight = Math.sin(phase);
          m.dy = -(hop ? 12 : 3) * lift;
          m.sy = 1 + (lift - 0.5) * (hop ? 0.09 : 0.025);
          m.sx = 1 - (m.sy - 1) * 0.7;
          m.rot = (hop ? 0.035 : 0.023) * weight * p.facing;
          m.headRot = -0.035 * Math.sin(phase - 0.5);
          break;
        }
        const s = Math.abs(Math.sin(t * 9));
        m.dy = -s * 10;
        m.sy = 0.95 + 0.08 * s;
        m.sx = 1.04 - 0.06 * s;
        m.rot = 0.05 * Math.sin(t * 9);
        break;
      }
      case 'sleep': {
        m.sy = 0.86 + 0.03 * Math.sin(time * 1.6);
        m.sx = 1.1 - 0.02 * Math.sin(time * 1.6);
        break;
      }
      case 'drag': {
        if (gait) {
          const stretch = 0.08 * Math.exp(-6 * t) * Math.sin(19 * t);
          m.sy = 1 + stretch; m.sx = 1 - stretch * 0.6;
          m.dy = stretch * height;
        } else { m.sy = 1.12; m.sx = 0.9; }
        break;
      }
      case 'fall':
      case 'jump': { m.sy = 1.1; m.sx = 0.92; break; }
      case 'land': {
        const w = Math.exp(-7 * t) * Math.cos(20 * t);
        m.sy = 1 - 0.3 * w; m.sx = 1 + 0.25 * w;
        break;
      }
      case 'happy':
      case 'pet': {
        if (state === 'pet') { m.rot = 0.06 * Math.sin(time * 7); m.sy = 1 - 0.04 * Math.abs(Math.sin(time * 7)); break; }
        if (gait) {
          // Crouch, take off, then absorb the landing with a damped rebound.
          const u = Math.max(0, Math.min(1, (t - 0.1) / 0.42));
          const settle = Math.max(0, t - 0.52);
          const compression = t < 0.1 ? Math.sin(t * Math.PI * 5)
            : t < 0.52 ? Math.exp(-u * 14) : Math.min(1, settle / 0.045) * Math.exp(-11 * settle) * Math.cos(25 * settle - 1);
          m.dy = -(gait === 'hop' ? 54 : 40) * 4 * u * (1 - u);
          m.sy = 1 - 0.14 * compression + 0.04 * Math.sin(Math.PI * u);
          m.sx = 1 - 0.7 * (m.sy - 1);
          break;
        }
        const k = Math.min(t / 0.55, 1);
        if (k < 1) {
          m.dy = -55 * Math.sin(Math.PI * k);
          m.sy = 1.08; m.sx = 0.94;
        } else {
          const w = Math.exp(-10 * (t - 0.55)) * Math.cos(25 * (t - 0.55));
          m.sy = 1 - 0.2 * w; m.sx = 1 + 0.15 * w;
        }
        break;
      }
      case 'yawn': {
        // stretch long and low, then come back up
        const s = Math.sin(Math.PI * Math.min(t / 2.2, 1));
        m.sx = 1 + 0.2 * s; m.sy = 1 - 0.18 * s; m.rot = 0.08 * s; m.headRot = -0.15 * s;
        break;
      }
      case 'tilt': {
        const k = Math.min(t / 2.4, 1);
        const a = 0.22 * Math.sin(k * Math.PI * 2) * Math.sin(k * Math.PI);
        m.headRot = a * 1.6; m.rot = a * 0.35;
        break;
      }
      case 'eat': {
        const b = Math.abs(Math.sin(t * 6));
        m.rot = 0.14 + 0.05 * b; m.sy = 0.95 - 0.03 * b; m.headRot = 0.2 + 0.08 * b;
        break;
      }
      case 'squash': { const q = p.squash || 0; m.sy = 1 - 0.45 * q; m.sx = 1 + 0.35 * q; break; }
      case 'turn': {
        m.sx = Math.max(0.06, Math.abs(Math.cos(Math.PI * Math.min(t / 0.7, 1))));
        break;
      }
      case 'fly': {
        const flap = Math.sin(t*14);
        m.rot = 0.08*Math.sin(t*3); m.sy = 1.02+0.015*flap;
        m.dy=2*flap; m.headRot=-0.06*Math.sin(t*3-0.4); break;
      }
      case 'sing': { m.rot = 0.09 * Math.sin(time * 3.2); m.sy = 1 + 0.03 * Math.sin(time * 6.4); m.headRot = 0.1 * Math.sin(time * 3.2); break; }
      case 'curl':
      case 'uncurl': {
        let k = Math.min(t / 0.6, 1); if (state === 'uncurl') k = 1 - k;
        m.sx = 1 - 0.6 * k; m.sy = 1 - 0.7 * k; m.dy = -30 * Math.sin(Math.PI * k);
        break;
      }
      default: break;
    }
    m.headRot += p.headTilt || 0;
    return m;
  }

  // Apply a motion with the feet staying planted at (0, 0).
  function applyMotion(ctx, m, h) {
    ctx.translate(0, m.dy);
    if (m.rot) { ctx.translate(0, -h / 2); ctx.rotate(m.rot); ctx.translate(0, h / 2); }
    ctx.scale(m.sx, m.sy);
  }

  // The curled-up ball form, drawn in code when there's no ball.png.
  function drawProceduralBall(ctx, p, color, outline, size) {
    const r = size / 2;
    const bounce = Math.abs(Math.sin(p.time * 5));
    const sy = 0.92 + 0.08 * bounce;
    ctx.save();
    ctx.scale(1 / sy, sy);
    ctx.lineWidth = 2.5; ctx.strokeStyle = outline; ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, -r, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // two little round ears, then the body over them
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(s * r * 0.5, -r * 1.8, r * 0.22, r * 0.3, s * 0.35, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, -r, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const eyeOpen = p.state !== 'sleep' && !p.blink;
    for (const s of [-1, 1]) {
      const ex = s * r * 0.33 + p.gaze.x * 2; const ey = -r * 1.05 + p.gaze.y * 2;
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.24, eyeOpen ? r * 0.3 : r * 0.06, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (eyeOpen) { ctx.fillStyle = outline; ctx.beginPath(); ctx.arc(ex + p.gaze.x * 2, ey, r * 0.11, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  /* ---------- "procedural": Mochi, the placeholder ---------- */
  function proceduralLook(def) {
    const c = Object.assign({
      body: '#FFF1DC', outline: '#3B2A1E', blush: '#FFB3B3', eye: '#2B1F17',
    }, def.colors || {});
    const W = 110; const H = 96;

    function ear(ctx, side) {
      ctx.beginPath();
      ctx.moveTo(side * 18, -84);
      ctx.quadraticCurveTo(side * 34, -112, side * 42, -78);
      ctx.closePath();
      ctx.fillStyle = c.body; ctx.fill(); ctx.stroke();
    }

    function eyeMode(p) {
      switch (p.state) {
        case 'sleep': case 'yawn': case 'eat': case 'squash': return 'sleep';
        case 'happy': case 'pet': case 'sing': return 'happy';
        case 'drag': return 'squint';
        case 'fall': case 'jump': case 'surprise': return 'wide';
        default: return p.blink ? 'blink' : 'open';
      }
    }

    function eyes(ctx, p) {
      const ex = 19; const ey = -50;
      ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = c.eye; ctx.fillStyle = c.eye;
      const mode = eyeMode(p);
      for (const side of [-1, 1]) {
        const x = side * ex;
        ctx.beginPath();
        if (mode === 'sleep') {
          ctx.arc(x, ey - 2, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
        } else if (mode === 'happy') {
          ctx.moveTo(x - 7, ey + 2); ctx.lineTo(x, ey - 5); ctx.lineTo(x + 7, ey + 2); ctx.stroke();
        } else if (mode === 'blink' || mode === 'squint') {
          ctx.moveTo(x - 7, ey + (mode === 'squint' ? side * -2 : 0)); ctx.lineTo(x + 7, ey + (mode === 'squint' ? side * 2 : 0)); ctx.stroke();
        } else if (mode === 'wide') {
          ctx.arc(x, ey, 9, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(x, ey, 3.5, 0, Math.PI * 2); ctx.fill();
        } else {
          const gx = x + p.gaze.x * 3; const gy = ey + p.gaze.y * 3;
          ctx.ellipse(gx, gy, 6.5, 8.5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.fillStyle = '#fff';
          ctx.arc(gx + 2, gy - 3, 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = c.eye;
        }
      }
      // mouth
      ctx.beginPath(); ctx.lineWidth = 2.5;
      const open = p.state === 'yawn' || p.state === 'sing' || mode === 'wide';
      if (open) { ctx.ellipse(0, -31, p.state === 'yawn' ? 6 : 4, p.state === 'yawn' ? 8 : 5, 0, 0, Math.PI * 2); ctx.stroke(); }
      else if (mode === 'sleep') { ctx.moveTo(-3, -33); ctx.lineTo(3, -33); ctx.stroke(); }
      else {
        ctx.moveTo(-7, -35); ctx.quadraticCurveTo(-3.5, -30, 0, -34);
        ctx.quadraticCurveTo(3.5, -30, 7, -35); ctx.stroke();
      }
    }

    return {
      size: { w: W, h: H + 20 },
      ballSize: 44,
      ready: Promise.resolve(),
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration: (s) => ONE_SHOT[s] || null,
      after: (s) => AFTER[s] || 'idle',
      draw(ctx, p) {
        const m = motion(p);
        ctx.save();
        if (p.facing < 0) ctx.scale(-1, 1);
        applyMotion(ctx, m, H);
        ctx.lineWidth = 3; ctx.strokeStyle = c.outline; ctx.lineJoin = 'round';
        // the whole mochi is "head", so head tilt rotates it a bit more
        if (m.headRot) { ctx.translate(0, -H * 0.4); ctx.rotate(m.headRot * 0.5); ctx.translate(0, H * 0.4); }
        ear(ctx, -1); ear(ctx, 1);
        ctx.beginPath();
        ctx.moveTo(-50, -10);
        ctx.bezierCurveTo(-58, -70, -30, -92, 0, -92);
        ctx.bezierCurveTo(30, -92, 58, -70, 50, -10);
        ctx.quadraticCurveTo(48, 0, 36, 0);
        ctx.lineTo(-36, 0);
        ctx.quadraticCurveTo(-48, 0, -50, -10);
        ctx.closePath();
        ctx.fillStyle = c.body; ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.blush; ctx.globalAlpha = 0.7;
        ctx.beginPath(); ctx.ellipse(-31, -38, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(31, -38, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        eyes(ctx, p);
        ctx.restore();
      },
      drawBall(ctx, p) { drawProceduralBall(ctx, p, c.body, c.outline, 44); },
    };
  }

  /* ---------- helpers for image-based looks ---------- */
  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not load ${url}`));
      img.src = url;
    });
  }

  // If a pose has no art of its own, borrow from a similar one.
  const FALLBACK = {
    walk: ['idle'], sleep: ['idle'], drag: ['fall', 'idle'], fall: ['drag', 'idle'],
    land: ['idle'], happy: ['idle'], surprise: ['happy', 'idle'], jump: ['fall', 'drag', 'idle'],
    yawn: ['sleep', 'idle'], tilt: ['idle'], eat: ['idle'], pet: ['happy', 'idle'], squash: ['land', 'idle'],
    turn: ['back', 'idle'], fly: ['fall', 'happy', 'idle'], sing: ['happy', 'idle'], type: ['idle'],
    curl: ['ball', 'idle'], uncurl: ['ball', 'idle'], peek: ['idle'],
  };
  function pick(states, s) {
    if (states[s]) return states[s];
    for (const f of FALLBACK[s] || []) if (states[f]) return states[f];
    return states.idle;
  }

  /* ---------- "image": your drawings, animated in code ---------- */
  function imageLook(def, baseUrl) {
    const anchor = def.anchor || null; // feet point inside the picture, in px ("anchors": { pose: {x, y} } overrides per pose)
    const scale = def.artScale || 1;   // shrink big drawings to pet size
    const imgs = {};
    const files = Object.assign({ idle: def.image }, def.images || {});
    const parts = def.parts || null;   // { body, head, pivot: {x, y} } same canvas size as the main image
    const partImgs = {};
    const loads = Object.entries(files).map(async ([s, f]) => { imgs[s] = await loadImage(baseUrl + f); });
    const stride = def.stride;
    const morph = def.morph;
    const pickup = def.pickup;
    let lift, toss;
    if (pickup) {
      const sequence = (dir) => Promise.all(Array.from({ length: 12 }, (_, i) =>
        loadImage(baseUrl + dir + '/' + i + '.png')));
      loads.push(Promise.all([sequence('lift'), sequence('toss')]).then(([a, b]) => {
        lift = a;
        toss = b;
      }).catch((e) => console.warn(e.message)));
    }

    function drawPickup(ctx, p) {
      const ratio = def.views.idle * scale / pickup.height;
      const t = p.t;
      ctx.save();
      ctx.scale(ratio, ratio);
      if (p.state === 'drag') {
        // First four drawings lift the pet. Choose the outward or returning
        // poses from the pendulum so reversing the mouse reverses the kick.
        const strength = Math.min(3, Math.round(Math.abs(p.swing) * 6));
        const returning = p.swing * p.swingV < 0;
        const pose = strength === 0 && t > 0.4 ? 11 : returning ? 11 - strength : 4 + strength;
        const i = t < 0.18 ? Math.floor(t / 0.045) : pose;
        if (i >= 4 && strength && p.swing * pickup.direction < 0) ctx.scale(-1, 1);
        const top = look.size.h * 0.95 / ratio;
        const offset = (pickup.liftHeights[i] - top) * Math.min(1, t / 0.18);
        ctx.translate(0, offset - 3 * Math.sin(t * 6));
        const stretch=0.025*Math.sin(t*9)*Math.exp(-1.8*t);
        ctx.translate(0,-pickup.liftHeights[i]);
        ctx.scale(1-stretch,1+stretch); ctx.translate(0,pickup.liftHeights[i]);
        ctx.drawImage(lift[i], -pickup.gripX[i], -417);
      } else if (p.state === 'fall') {
        // Skip the launch on a quiet release. Hold the apex until descent.
        const launch = Math.abs(p.vx) > 290 || p.vy < 0;
        const i = launch && t < 0.2 ? Math.floor(t * 20)
          : 4 + Math.max(0, Math.min(3, Math.floor(p.vy / 210)));
        if (p.vx < 0) ctx.scale(-1, 1);
        ctx.drawImage(toss[i], -210, -417);
      } else {
        const force = Math.min(1, p.impact / 900);
        const i = t < 0.08 && force === 1 ? 8 : t < 0.16 ? 9 : t < 0.29 ? 10 : 11;
        const bounce = force * Math.sin(t * 24) * Math.exp(-7 * t);
        ctx.scale(1 + 0.12 * bounce, 1 - 0.16 * bounce);
        ctx.drawImage(toss[i], -210, -417);
      }
      ctx.restore();
    }
    let transition;
    if (morph) {
      const frames = morph.heights.map((_, i) => loadImage(baseUrl + 'morph/' + i + '.png'));
      loads.push(Promise.all(frames).then((v) => { transition = v; }).catch((e) => console.warn(e.message)));
    }
    // Match the painted stride to the standing palette once, before texture upload.
    function gradeStride(frames, curves) {
      const tables = curves.map(points => Uint8ClampedArray.from({length:256}, (_, x) => {
        const i = points.findIndex(([end]) => x <= end);
        if (i === 0) return points[0][1];
        const [a,b] = points[i-1], [c,d] = points[i];
        return b + (x-a)*(d-b)/(c-a);
      }));
      return frames.map(frame => {
        const surface = document.createElement('canvas');
        surface.width = frame.width; surface.height = frame.height;
        const ctx = surface.getContext('2d');
        ctx.drawImage(frame,0,0);
        const pixels = ctx.getImageData(0,0,frame.width,frame.height);
        const data = pixels.data;
        for (let i=0; i<data.length; i+=4) {
          if (!data[i+3]) continue;
          data[i] = tables[0][data[i]];
          data[i+1] = tables[1][data[i+1]];
          data[i+2] = tables[2][data[i+2]];
        }
        ctx.putImageData(pixels,0,0);
        return surface;
      });
    }
    let steps;
    if (stride) {
      const frames = Array.from({ length: stride.frames }, (_, i) => loadImage(baseUrl + 'stride/' + i + '.png'));
      loads.push(Promise.all(frames).then(v => {
        steps = v;
        if (stride.toneCurves) steps = gradeStride(v,stride.toneCurves);
      }).catch((e) => console.warn(e.message)));
    }
    function drawStride(ctx, p) {
      const cycle = (p.strideDistance ?? p.t * look.walkSpeed) / stride.distance;
      const index = Math.floor(cycle * steps.length) % steps.length;
      const frame = steps[index];
      const ratio = stride.height * scale / frame.height;
      const x = -stride.anchor.x * ratio; const y = -stride.anchor.y * ratio;
      const w = frame.width * ratio; const h = frame.height * ratio;
      const phase = 2 * Math.PI * cycle;
      const lift = Math.sin(phase) ** 2;
      ctx.save();
      if (p.facing < 0) ctx.scale(-1, 1);
      // The girl's supporting shoe stays planted. The rabbit leaves the floor twice per cycle.
      if (def.gait === 'hop') ctx.translate(0, -8 * lift);
      const live = def.live && def.live.stride;
      if (!live || !drawFace(ctx, frame, x, y, w, h, live, {
        gaze: p.gaze, turn: p.turn, open: p.open,
        roll: p.roll - 0.025 * Math.sin(phase - 0.5), ear: p.ear + Math.sin(phase-0.6)*0.04, breath: Math.sin(phase),
      })) ctx.drawImage(frame, x, y, w, h);
      ctx.restore();
    }
    // Front, slight right, right diagonal, profile, rear diagonal, back,
    // left rear diagonal, left profile and left diagonal.
    const views = {};
    for (const pose of Object.keys(def.views || {})) {
      const frames = Array.from({ length: 9 }, (_, i) => loadImage(baseUrl + 'views/' + pose + '/' + i + '.png'));
      loads.push(Promise.all(frames).then((v) => { views[pose] = v; }).catch((e) => console.warn(e.message)));
    }
    // where the feet are, so she stays put while the drawings change (the tail makes them lopsided)
    const feet = new Map();
    function feetX(frame) {
      if (feet.has(frame)) return feet.get(frame);
      const rows = Math.ceil(frame.height * 0.05);
      const c = document.createElement('canvas'); c.width = frame.width; c.height = rows;
      const g = c.getContext('2d'); g.drawImage(frame, 0, rows - frame.height);
      const px = g.getImageData(0, 0, c.width, rows).data;
      let lo = c.width; let hi = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 128) { const x = ((i - 3) / 4) % c.width; lo = Math.min(lo, x); hi = Math.max(hi, x); }
      feet.set(frame, (lo + hi + 1) / 2);
      return feet.get(frame);
    }
    // A negative index is that view mirrored. With an entry in "live" ("idle/0") the face moves too.
    function drawView(ctx, pose, index, height, maxWidth, p, m) {
      const n = Math.abs(index); const flip = index < 0 ? -1 : 1;
      const frame = views[pose][n];
      const ratio = Math.min(height / frame.height, maxWidth / frame.width);
      const w = frame.width * ratio; const h = frame.height * ratio;
      const x = -(pose === 'idle' ? feetX(frame) * ratio : w / 2);
      ctx.save();
      ctx.scale(flip, 1);
      const cfg = def.live && def.live[`${pose}/${n}`];
      const side = p && p.facing * flip; // gaze and roll are measured forwards, the views as seen on screen
      if (!cfg || !p || !drawFace(ctx, frame, x, -h, w, h, cfg, {
        gaze: { x: p.gaze.x * side, y: p.gaze.y }, turn: { x: p.lean * flip, y: p.turn.y },
        roll: (m.headRot + p.roll) * side, ear: p.ear * side, open: p.open, breath: Math.sin(p.time * 2.4 - 0.5),
      })) ctx.drawImage(frame, x, -h, w, h);
      ctx.restore();
    }
    // Reverse the same sequence when unfolding. Keep the contact point fixed.
    function drawCurl(ctx, p) {
      const k = Math.min(1, p.t / 0.6);
      const u = p.state === 'curl' ? k : 1 - k;
      const fold = Math.min(1, u / 0.58);
      const ease = fold * fold * (3 - 2 * fold);
      const ball = look.ballSize;
      const height = def.views.idle * scale;
      const lift = Math.sin(Math.PI * u) ** 2;
      ctx.save();
      if (!p.morphing) ctx.translate(0, -18 * lift);
      if (u < 0.64) {
        ctx.save();
        ctx.globalAlpha *= Math.min(1,(0.64-u)/0.12);
        const size = height + (ball - height) * ease;
        ctx.scale(1 + 0.32 * ease, 1);
        drawView(ctx, 'idle', p.view ?? 0, size, look.size.w, p, { headRot: 0 });
        ctx.restore();
      }
      if (u>0.52) {
        ctx.globalAlpha *= Math.min(1,(u-0.52)/0.12);
        const bounce = Math.sin(Math.PI * (u - 0.52) / 0.48);
        ctx.scale(1 + 0.08 * bounce, 1 - 0.08 * bounce);
        drawView(ctx, 'ball', 0, ball, ball);
      }
      ctx.restore();
    }
    if (parts) {
      for (const k of ['body', 'head']) loads.push(loadImage(baseUrl + parts[k]).then((i) => { partImgs[k] = i; }));
    }
    const colors = def.colors || {};
    const look = {
      size: { w: 100, h: 100 },
      ballSize: def.ballSize || 46,
      ready: Promise.all(loads).then(() => {
        look.size = { w: imgs.idle.width * scale, h: imgs.idle.height * scale };
        // Reuse the loaded drawings without running a live face shader per helper.
        look.hasHands = !!(views.idle && def.live?.['idle/0'] && def.activityRig);
        if (views.idle && views.ball) {
          look.helperFrame = (pose, index) => (views[pose] || views.idle)[index];
        }
        if (transition) look.morphFrom = morph.from;
        look.hasPickup = !!(lift && toss);
      }),
      drawMorph(ctx, progress) {
        // Keep feet planted and ease the height between successive drawings.
        const { heights, anchor: pivot } = morph;
        const pos = Math.min(progress * transition.length, transition.length - 1);
        const i = Math.floor(pos);
        const frame = transition[i];
        const height = heights[i] + ((heights[i + 1] ?? heights[i]) - heights[i]) * (pos - i);
        const ratio = def.views.idle * scale / heights.at(-1);
        const sy = ratio * height / heights[i];
        ctx.drawImage(frame, -pivot.x * ratio, -pivot.y * sy, frame.width * ratio, frame.height * sy);
      },
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration: (s) => ONE_SHOT[s] || null,
      after: (s) => AFTER[s] || 'idle',
      draw(ctx, p) {
        if (look.hasHands && p.state==='idle' && p.rig?.hands>0.04 && !p.manualView) {
          drawActivity(ctx,{...p,state:'settle'},views.idle[0],def.live['idle/0'],def.views.idle*scale);
          return;
        }
        if (look.hasHands && p.rig && !p.manualView && p.view===0 && ['idle','tilt','pet'].includes(p.state)) {
          const height=def.views.idle*scale;
          const m=motion(p,def.gait,height);
          ctx.save(); applyMotion(ctx,m,height);
          PetRig.paint(ctx,views.idle[0],def.live['idle/0'],height,{...p,roll:p.roll+m.headRot});
          ctx.restore(); return;
        }
        if (look.hasHands && (['type','sing','read','dance','stretch','fish','clean','climb'].includes(p.state) || (p.state === 'eat' && p.meal))) {
          drawActivity(ctx, p, views.idle[0], def.live['idle/0'], def.views.idle * scale);
          return;
        }
        if (look.hasPickup && !p.manualView && (p.state === 'drag' ||
            (p.state === 'fall' && p.fromDrag) || (p.state === 'land' && p.impact != null))) {
          drawPickup(ctx, p);
          return;
        }
        if (steps && p.state === 'walk' && p.view == null) {
          drawStride(ctx, p);
          return;
        }
        if ((p.state === 'curl' || p.state === 'uncurl') && views.idle && views.ball) {
          drawCurl(ctx, p);
          return;
        }
        const m = motion(p, def.gait, look.size.h);
        // turning round: show the back view in the middle of the turn, if there is one
        let pose = p.state;
        if (pose === 'turn') pose = (p.t > 0.2 && p.t < 0.5 && imgs.back) ? 'back' : 'idle';
        const img = pick(imgs, pose);
        const w = img.width * scale; const h = img.height * scale;
        // feet point: per-pose "anchors" first, then the main "anchor", then bottom-centre
        const poseName = Object.keys(imgs).find((k) => imgs[k] === img);
        let view = p.view;
        if (p.state === 'turn' && views.idle && view == null) {
          // The engine reverses facing halfway through the turn.
          const start = p.t < 0.35 ? p.facing : -p.facing;
          const progress = Math.min(1, p.t / 0.7);
          const step = Math.round(3 - 3 * Math.cos(Math.PI * progress));
          view = start > 0 ? 2 + step : 8 - step;
          m.sx = 1;
          m.dy = -7 * Math.sin(Math.PI * progress) ** 2;
        }
        if (view != null && views[poseName]) {
          ctx.save();
          applyMotion(ctx, m, h);
          drawView(ctx, poseName, view, def.views[poseName] * scale, w, p, m);
          ctx.restore();
          return;
        }
        const an = (def.anchors && def.anchors[poseName]) || anchor;
        const ax = (an ? an.x : img.width / 2) * scale;
        const ay = (an ? an.y : img.height) * scale;
        ctx.save();
        if (p.facing !== (def.faces === 'left' ? -1 : 1)) ctx.scale(-1, 1);
        applyMotion(ctx, m, h);
        const useParts = parts && img === imgs.idle && partImgs.body && partImgs.head;
        if (useParts) {
          // body, then the head turned around the neck
          ctx.drawImage(partImgs.body, -ax, -ay, w, h);
          const px = parts.pivot.x * scale - ax; const py = parts.pivot.y * scale - ay;
          ctx.translate(px, py);
          ctx.rotate(m.headRot + p.gaze.x * 0.08);
          ctx.translate(p.gaze.x * 2, p.gaze.y * 1.5);
          ctx.translate(-px, -py);
          ctx.drawImage(partImgs.head, -ax, -ay, w, h);
        } else if (def.live && def.live[poseName] && drawFace(ctx, img, -ax, -ay, w, h, def.live[poseName], {
          turn: p.turn, gaze: p.gaze, roll: m.headRot + p.roll, ear: p.ear, open: p.open,
        })) {
          // drawn with a living face, see face.js
        } else {
          if (m.headRot && img === imgs.idle) { ctx.translate(0, -h * 0.5); ctx.rotate(m.headRot * 0.4); ctx.translate(0, h * 0.5); }
          ctx.drawImage(img, -ax, -ay, w, h);
        }
        ctx.restore();
      },
      drawBall(ctx, p) {
        if (imgs.ball) {
          const b = look.ballSize;
          const bounce = Math.sin(p.time * 5) ** 2;
          const r = imgs.ball.height / imgs.ball.width;
          ctx.save();
          if (p.state === 'walk') ctx.translate(0, -8 * bounce);
          const sy = p.state === 'walk' ? 0.92 + 0.12 * bounce : 1 + 0.024 * Math.sin(p.time * 2.4);
          ctx.scale(1 / sy, sy);
          if (p.view != null && views.ball) drawView(ctx, 'ball', p.view, b, b);
          else ctx.drawImage(imgs.ball, -b / 2, -b * r, b, b * r);
          ctx.restore();
        } else {
          drawProceduralBall(ctx, p, colors.ball || colors.body || '#FFF1DC', colors.outline || '#5A3B2A', look.ballSize);
        }
      },
    };
    return look;
  }

  /* ---------- "sprites": full frame-by-frame animation ---------- */
  function spriteLook(def, baseUrl) {
    const frame = def.frame;         // { w, h } of one frame
    const anchor = def.anchor || { x: frame.w / 2, y: frame.h };
    const scale = def.artScale || 1;
    const states = {};
    const colors = def.colors || {};
    const ready = Promise.all(Object.entries(def.states).map(async ([s, cfg]) => {
      states[s] = Object.assign({ fps: 8, loop: true }, cfg, { img: await loadImage(baseUrl + cfg.sheet) });
      states[s].cols = cfg.cols || cfg.frames;
    }));
    function frameOf(st, t) {
      const n = Math.floor(t * st.fps);
      return st.loop ? n % st.frames : Math.min(n, st.frames - 1);
    }
    function blit(ctx, st, i) {
      const sx = (i % st.cols) * frame.w;
      const sy = Math.floor(i / st.cols) * frame.h;
      ctx.drawImage(st.img, sx, sy, frame.w, frame.h,
        -anchor.x * scale, -anchor.y * scale, frame.w * scale, frame.h * scale);
    }
    return {
      size: { w: frame.w * scale, h: frame.h * scale },
      ballSize: def.ballSize || 40,
      ready,
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration(s) {
        const st = pick(states, s);
        if (!st.loop && states[s]) return st.frames / st.fps;
        return ONE_SHOT[s] || null; // looping art used for a one-shot pose
      },
      after: (s) => AFTER[s] || 'idle',
      draw(ctx, p) {
        const st = pick(states, p.state);
        const m = st === states[p.state] ? { sx: 1, sy: 1, dy: 0, rot: 0 } : motion(p);
        ctx.save();
        if (def.pixelArt) ctx.imageSmoothingEnabled = false;
        if (p.facing !== (def.faces === 'left' ? -1 : 1)) ctx.scale(-1, 1);
        applyMotion(ctx, m, frame.h * scale);
        blit(ctx, st, frameOf(st, p.t));
        ctx.restore();
      },
      drawBall(ctx, p) {
        if (states.ball) { ctx.save(); blit(ctx, states.ball, frameOf(states.ball, p.time)); ctx.restore(); return; }
        drawProceduralBall(ctx, p, colors.ball || '#8FD3FF', colors.outline || '#1E2A3B', 40);
      },
    };
  }

  window.createLook = function createLook(pet) {
    const def = pet.def;
    if (def.type === 'sprites') return spriteLook(def, pet.baseUrl);
    if (def.type === 'image') return imageLook(def, pet.baseUrl);
    return proceduralLook(def);
  };
}());
