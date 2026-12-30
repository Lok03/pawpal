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
//                        p = { state, t, time, facing, gaze, blink }
//   ready             -> Promise that resolves once images are loaded

/* global window, Image */
(function () {
  // poses that play once and then return to idle (seconds)
  const ONE_SHOT = {
    land: 0.5, happy: 0.8,
  };

  // Squash / stretch / hop / tilt for each pose. Used by "procedural" and "image".
  function motion(p) {
    const { state, t, time } = p;
    const m = { sx: 1, sy: 1, dy: 0, rot: 0 };
    switch (state) {
      case 'idle': {
        m.sy = 1 + 0.025 * Math.sin(time * 2.4);
        m.sx = 1 - (m.sy - 1) * 0.8;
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
      case 'happy': {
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
      default: break;
    }
    return m;
  }

  // Apply a motion with the feet staying planted at (0, 0).
  function applyMotion(ctx, m, h) {
    ctx.translate(0, m.dy);
    if (m.rot) { ctx.translate(0, -h / 2); ctx.rotate(m.rot); ctx.translate(0, h / 2); }
    ctx.scale(m.sx, m.sy);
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
        case 'sleep': return 'sleep';
        case 'happy': return 'happy';
        case 'drag': return 'squint';
        case 'fall': case 'jump': return 'wide';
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
      if (mode === 'wide') { ctx.ellipse(0, -31, 4, 5, 0, 0, Math.PI * 2); ctx.stroke(); }
      else if (mode === 'sleep') { ctx.moveTo(-3, -33); ctx.lineTo(3, -33); ctx.stroke(); }
      else {
        ctx.moveTo(-7, -35); ctx.quadraticCurveTo(-3.5, -30, 0, -34);
        ctx.quadraticCurveTo(3.5, -30, 7, -35); ctx.stroke();
      }
    }

    return {
      size: { w: W, h: H + 20 },
      ready: Promise.resolve(),
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration: (s) => ONE_SHOT[s] || null,
      draw(ctx, p) {
        const m = motion(p);
        ctx.save();
        if (p.facing < 0) ctx.scale(-1, 1);
        applyMotion(ctx, m, H);
        ctx.lineWidth = 3; ctx.strokeStyle = c.outline; ctx.lineJoin = 'round';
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
    land: ['idle'], happy: ['idle'], jump: ['fall', 'drag', 'idle'],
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
    if (parts) {
      for (const k of ['body', 'head']) loads.push(loadImage(baseUrl + parts[k]).then((i) => { partImgs[k] = i; }));
    }
    const look = {
      size: { w: 100, h: 100 },
      ready: Promise.all(loads).then(() => {
        look.size = { w: imgs.idle.width * scale, h: imgs.idle.height * scale };
      }),
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration: (s) => ONE_SHOT[s] || null,
      draw(ctx, p) {
        const m = motion(p);
        const img = pick(imgs, p.state);
        const w = img.width * scale; const h = img.height * scale;
        // feet point: per-pose "anchors" first, then the main "anchor", then bottom-centre
        const poseName = Object.keys(imgs).find((k) => imgs[k] === img);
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
          ctx.rotate(p.gaze.x * 0.08);
          ctx.translate(p.gaze.x * 2, p.gaze.y * 1.5);
          ctx.translate(-px, -py);
          ctx.drawImage(partImgs.head, -ax, -ay, w, h);
        } else {
          ctx.drawImage(img, -ax, -ay, w, h);
        }
        ctx.restore();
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
      ready,
      lines: def.lines,
      walkSpeed: def.walkSpeed || 70,
      duration(s) {
        const st = pick(states, s);
        if (!st.loop && states[s]) return st.frames / st.fps;
        return ONE_SHOT[s] || null; // looping art used for a one-shot pose
      },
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
    };
  }

  window.createLook = function createLook(pet) {
    const def = pet.def;
    if (def.type === 'sprites') return spriteLook(def, pet.baseUrl);
    if (def.type === 'image') return imageLook(def, pet.baseUrl);
    return proceduralLook(def);
  };
}());
