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

/* global window, Image, drawFace */
(function () {
  // poses that play once and then return to idle (seconds)
  const ONE_SHOT = {
    land: 0.5, happy: 0.8, surprise: 0.6, yawn: 2.2, tilt: 2.4, turn: 0.7, curl: 0.6, uncurl: 0.6,
  };
  // the pose that ends a one-shot, when it isn't 'idle'
  const AFTER = { yawn: 'sleep', curl: 'ball' };

  // Squash / stretch / hop / tilt for each pose. Used by "procedural" and "image".
  function motion(p) {
    const { state, t, time } = p;
    const m = { sx: 1, sy: 1, dy: 0, rot: 0, headRot: 0 };
    switch (state) {
      case 'idle':
      case 'type': {
        m.sy = 1 + 0.025 * Math.sin(time * 2.4);
        m.sx = 1 - (m.sy - 1) * 0.8;
        if (state === 'type') m.dy = -Math.abs(Math.sin(time * 14)) * 1.5;
        break;
      }
      case 'walk': {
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
      case 'drag': { m.sy = 1.12; m.sx = 0.9; break; } // the swing is done by the engine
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
        if (p.round) { const k = Math.sin(Math.PI * Math.min(t / 0.7, 1)); m.sx = 1 - 0.3 * k * k; m.dy = -12 * k; break; }
        m.sx = Math.max(0.06, Math.abs(Math.cos(Math.PI * Math.min(t / 0.7, 1))));
        break;
      }
      case 'fly': { m.rot = 0.07 * Math.sin(time * 3); m.sy = 1.04; break; }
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
    // Front, slight right, right diagonal, profile, rear diagonal, back,
    // left rear diagonal, left profile and left diagonal.
    const views = {};
    for (const pose of Object.keys(def.views || {})) {
      const frames = Array.from({ length: 9 }, (_, i) => loadImage(baseUrl + 'views/' + pose + '/' + i + '.png'));
      loads.push(Promise.all(frames).then((v) => { views[pose] = v; }).catch((e) => console.warn(e.message)));
    }
    function drawView(ctx, pose, index, height, maxWidth) {
      const frame = views[pose][index];
      const ratio = Math.min(height / frame.height, maxWidth / frame.width);
      const w = frame.width * ratio; const h = frame.height * ratio;
      ctx.drawImage(frame, -w / 2, -h, w, h);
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
      }),
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration: (s) => ONE_SHOT[s] || null,
      after: (s) => AFTER[s] || 'idle',
      draw(ctx, p) {
        const m = motion(p);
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
          const step = Math.min(6, Math.floor(p.t * 10));
          view = start > 0 ? 2 + step : 8 - step;
          m.sx = 1;
        }
        if (view != null && views[poseName]) {
          ctx.save();
          applyMotion(ctx, m, h);
          drawView(ctx, poseName, view, def.views[poseName] * scale, w);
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
          const b = look.ballSize; const bounce = Math.abs(Math.sin(p.time * 5));
          const r = imgs.ball.height / imgs.ball.width;
          ctx.save(); ctx.scale(1 / (0.92 + 0.08 * bounce), 0.92 + 0.08 * bounce);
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
