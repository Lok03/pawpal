// How a pet is drawn.
//
// A look has this interface:
//   size              -> { w, h } unscaled size of the character in px
//   duration(state)   -> seconds for one-shot poses (land, happy…), or null
//   draw(ctx, p)      -> draw with the feet at (0, 0)
//                        p = { state, t, time, facing, gaze, blink }
//   ready             -> Promise that resolves once images are loaded

/* global window */
(function () {
  // poses that play once and then return to idle (seconds)
  const ONE_SHOT = {
    land: 0.5, happy: 0.8,
  };

  // Squash / stretch / hop / tilt for each pose.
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
      case 'fall': { m.sy = 1.1; m.sx = 0.92; break; }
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

  /* ---------- Mochi, drawn in code ---------- */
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
        case 'fall': return 'wide';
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

  window.createLook = function createLook(pet) {
    return proceduralLook(pet.def);
  };
}());
