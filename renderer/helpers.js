// Little helpers: miniature companions that come out of the pet and keep it
// company. They hop around, can be clicked, picked up, thrown (knocking others
// over like bowling pins), stacked into towers, merged into bigger ones,
// fired from a slingshot, sneeze at each other, sleep round the pet, and
// carry the plate at mealtime.
//
// Custom helper art takes priority, followed by the pet's own views,
// then the round procedural fallback for pets without views.
/* global window, Image, performance */
(function () {
  const G = 2400;
  const MAX = 12;

  window.createHelpers = function createHelpers(world) {
    let list = [];
    let nextId = 1;
    let target = 0;
    let spawnTimer = 0;
    let look = { color: '#FFF1DC', outline: '#3B2A1E', blush: '#FFB3B3', img: null };
    let grabbed = null;

    const s = () => world.scale();
    const unit = (h) => s() * Math.sqrt(h.level);
    const radius = (h) => (look.frame ? 16 : 12) * unit(h);
    function halfHeight(h) {
      if (!look.frame) return radius(h);
      const frame = miniFrame(h);
      return Math.min(world.pet.ball ? radius(h) : 24 * unit(h), radius(h) * frame.height / frame.width);
    }
    const byId = (id) => list.find((h) => h.id === id);
    const isFree = (h) => ['idle', 'sleep', 'dizzy', 'grumpy'].includes(h.state) && !h.carry;

    function setLook(def, baseUrl, petLook) {
      const c = def.colors || {};
      look = { color: c.helper || c.ball || c.body || '#FFF1DC', outline: c.outline || '#3B2A1E', blush: c.blush || '#FFB3B3', img: null };
      if (def.helper && def.helper.image) { const i = new Image(); i.src = baseUrl + def.helper.image; look.img = i; }
      else look.frame = petLook?.helperFrame;
    }

    function spawn() {
      const p = world.pet;
      const h = {
        id: nextId++, level: 1, state: 'air', t: 0, carry: null, on: null,
        x: p.x - p.facing * world.halfW() * 0.4, y: p.y - world.petH() * 0.3,
        vx: -p.facing * (160 + Math.random() * 140), vy: -420 - Math.random() * 120,
        facing: -p.facing, home: (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 220),
        next: 1 + Math.random() * 3, hopCool: 0, pokes: [], gy: null,
      };
      list.push(h);
      world.sound('helper');
      return h;
    }

    function setState(h, st) { h.state = st; h.t = 0; }

    /* ---------- where things can stand ---------- */
    function topOfPet() {
      const p = world.pet;
      if (['drag', 'fall', 'jump', 'peek', 'edgewalk', 'fly'].includes(p.state)) return null;
      return { x: p.x, y: p.y - world.petH() * (p.state === 'sleep' ? 0.8 : 0.96), w: world.halfW() * 0.8 };
    }
    function topOfHelper(b) { return { x: b.x, y: b.y - halfHeight(b) * 2, w: radius(b) * 0.9 }; }
    function baseOf(h) {
      if (!h.on) return null;
      if (h.on.kind === 'pet') return topOfPet();
      const b = byId(h.on.id);
      if (!b || !['idle', 'stacked', 'sleep', 'dizzy', 'grumpy'].includes(b.state)) return null;
      return topOfHelper(b);
    }
    function stackTargets(except) {
      const out = [];
      const tp = topOfPet(); if (tp) out.push({ ...tp, on: { kind: 'pet' } });
      for (const b of list) {
        if (b === except || b.state === 'air' || b.state === 'drag' || b.state === 'return') continue;
        if (list.some((o) => o.on && o.on.kind === 'helper' && o.on.id === b.id)) continue; // already has one on top
        out.push({ ...topOfHelper(b), on: { kind: 'helper', id: b.id } });
      }
      return out;
    }

    /* ---------- behaviour ---------- */
    function landOnGround(h) {
      const hard = h.vy > 1300;
      h.vx = 0; h.vy = 0;
      setState(h, hard ? 'dizzy' : 'idle');
      if (hard) world.sound('land');
    }

    function physics(h, dt) {
      const prevY = h.y;
      h.vy += G * dt; h.x += h.vx * dt; h.y += h.vy * dt;
      const sc = world.screen(); const r = radius(h);
      if (h.x < sc.left + r) { h.x = sc.left + r; h.vx = Math.abs(h.vx) * 0.6; }
      if (h.x > sc.right - r) { h.x = sc.right - r; h.vx = -Math.abs(h.vx) * 0.6; }
      if (h.y - 2 * halfHeight(h) < sc.top) { h.y = sc.top + 2 * halfHeight(h); h.vy = Math.abs(h.vy) * 0.4; }
      // knock over others like bowling pins
      const speed = Math.hypot(h.vx, h.vy);
      if (speed > 550) {
        for (const o of list) {
          if (o === h || !isFree(o) && o.state !== 'stacked') continue;
          if (Math.hypot(o.x - h.x, (o.y - halfHeight(o)) - (h.y - halfHeight(h))) < r + radius(o)) {
            o.on = null; setState(o, 'air'); o.vx = h.vx * 0.6 + (o.x - h.x) * 4; o.vy = -380; o.spin = true;
            h.vx *= 0.7;
            world.sound('helper');
          }
        }
        // bump off the pet's tummy
        const p = world.pet;
        if (!['drag', 'peek', 'ball'].includes(p.state) && Math.abs(h.x - p.x) < world.halfW() * 0.7
            && h.y > p.y - world.petH() * 0.8 && h.y - halfHeight(h) < p.y) {
          h.vx = -h.vx * 0.5 + (h.x < p.x ? -120 : 120);
          world.petBumped();
        }
      }
      if (h.vy > 0) {
        // land on top of another helper or the pet's head
        for (const tgt of stackTargets(h)) {
          if (prevY <= tgt.y && h.y >= tgt.y && Math.abs(h.x - tgt.x) < Math.max(tgt.w, r)) {
            h.on = tgt.on; h.x = tgt.x; h.y = tgt.y; h.vx = 0; h.vy = 0; setState(h, 'stacked');
            return;
          }
        }
        for (const w of world.perches()) {
          if (prevY <= w.y && h.y >= w.y && w.segs.some(([a, b]) => h.x > a + r && h.x < b - r)) {
            h.y = w.y; h.gy = w.y; landOnGround(h); return;
          }
        }
        if (h.y >= sc.floor) {
          h.y = sc.floor; h.gy = null;
          if (h.vy > 650) { h.vy = -h.vy * 0.3; h.vx *= 0.7; world.sound('land'); return; }
          landOnGround(h);
        }
      }
    }

    function hopToward(h, tx, strength = 1) {
      h.vy = -(240 + Math.random() * 80) * strength;
      h.vx = Math.max(-170, Math.min(170, (tx - h.x) * 1.3));
      h.facing = Math.sign(h.vx) || h.facing;
      setState(h, 'air');
    }

    function update(dt) {
      const p = world.pet;
      const petAwake = !['sleep', 'ball', 'curl', 'uncurl', 'yawn'].includes(p.state);
      // keep the right number of helpers out
      spawnTimer -= dt;
      const out = list.filter((h) => h.state !== 'return').length;
      if (spawnTimer <= 0 && petAwake && out < target && !['drag', 'fall', 'jump', 'peek', 'edgewalk', 'fly'].includes(p.state)) {
        spawn(); spawnTimer = 1.3;
      }
      if (out > target) {
        const extra = list.filter((h) => h.state !== 'return' && h !== grabbed && !h.carry).slice(-(out - target));
        extra.forEach(recall);
      }

      for (const h of list) {
        h.t += dt; h.hopCool -= dt;
        switch (h.state) {
          case 'air': physics(h, dt); break;
          case 'idle': {
            if (h.gy != null && !world.perches().some((w) => Math.abs(w.y - h.gy) < 1 && w.segs.some(([a, b]) => h.x > a && h.x < b))) {
              setState(h, 'air'); h.gy = null; break; // the window it stood on went away
            }
            if (!petAwake && p.state === 'sleep') {
              // gather round and nap next to the pet
              const spot = p.x + h.home * 0.45;
              if (Math.abs(spot - h.x) > 20 && h.gy == null && p.y >= world.screen().floor - 1) hopToward(h, spot, 0.8);
              else setState(h, 'sleep');
              break;
            }
            const md = Math.hypot(world.mouse.x - h.x, world.mouse.y - (h.y - halfHeight(h)));
            if (world.quiet()) { h.next = h.t + 1; break; }
            if (md < 50 && h.hopCool <= 0) { h.hopCool = 5; h.vy = -260; h.vx = 0; setState(h, 'air'); break; }
            if (h.t > h.next) {
              h.next = 1.5 + Math.random() * 4;
              if (Math.random() < 0.15) { setState(h, 'nap'); break; }
              const home = p.x + h.home;
              hopToward(h, Math.abs(home - h.x) > 40 ? home : h.x + (Math.random() - 0.5) * 120);
            }
            break;
          }
          case 'nap': if (h.t > 4 || Math.hypot(world.mouse.x - h.x, world.mouse.y - h.y) < 60) setState(h, 'idle'); break;
          case 'sleep': if (petAwake) setState(h, 'idle'); break;
          case 'stacked': {
            const b = baseOf(h);
            if (!b) { h.on = null; setState(h, 'air'); h.vy = -100; break; }
            h.x = b.x; h.y = b.y;
            break;
          }
          case 'dizzy': if (h.t > 2.5) setState(h, 'idle'); break;
          case 'grumpy': if (h.t > 4) setState(h, 'idle'); break;
          case 'sneeze':
            if (h.t > 0.5 && !h.sneezed) {
              h.sneezed = true; world.sound('sneeze');
              for (const o of list) {
                if (o === h || !isFree(o)) continue;
                const dx = o.x - h.x;
                if (Math.sign(dx) === h.facing && Math.abs(dx) < 220) { setState(o, 'air'); o.vx = h.facing * 520; o.vy = -300; o.spin = true; }
              }
            }
            if (h.t > 1) { h.sneezed = false; setState(h, 'idle'); }
            break;
          case 'return': {
            const tx = p.x; const ty = p.y - world.petH() * 0.35;
            const dx = tx - h.x; const dy = ty - h.y; const d = Math.hypot(dx, dy);
            const sp = 750 * dt;
            if (d < sp + 8) { h.gone = true; break; }
            h.x += (dx / d) * sp; h.y += (dy / d) * sp - Math.sin(h.t * 6) * 2;
            break;
          }
          case 'carry': {
            const c = h.carry;
            if (!c || c.tx == null) { h.carry = null; setState(h, 'idle'); break; }
            if (Math.abs(c.tx - h.x) < 8 && h.vy === 0) { if (c.onArrive) { c.onArrive(h); c.onArrive = null; if (h.carry === c) h.carry = null; } break; }
            if (h.t > 0.35) { setState(h, 'carry'); h.vy = -200; h.vx = Math.max(-140, Math.min(140, (c.tx - h.x) * 2)); h.facing = Math.sign(h.vx) || h.facing; }
            if (h.vy !== 0 || h.y < world.screen().floor) {
              h.vy += G * dt; h.x += h.vx * dt; h.y += h.vy * dt;
              if (h.y >= (h.carry.gy || world.screen().floor)) { h.y = h.carry.gy || world.screen().floor; h.vy = 0; h.vx = 0; }
            }
            break;
          }
          default: break;
        }
      }
      list = list.filter((h) => !h.gone);
    }

    /* ---------- drawing ---------- */
    function miniFrame(h) {
      let pose = 'idle';
      if (world.pet.ball) pose = 'ball';
      else if (h.state === 'nap' || h.state === 'sleep') pose = 'sleep';
      else if (h.state === 'drag' || h.state === 'aim') pose = 'drag';
      else if (h.state === 'air' && !h.spin) pose = 'happy';

      // Look forward near the pointer and turn slightly towards it from afar.
      return look.frame(pose, Math.abs(miniDirection(h)));
    }

    function miniDirection(h) {
      const dx = world.mouse.x - h.x;
      return h.state === 'air' ? h.facing : Math.abs(dx) > 80 ? Math.sign(dx) : 0;
    }

    function drawMini(ctx, h, height) {
      const frame = miniFrame(h);
      const k = height / frame.height;
      const w = frame.width * k;
      ctx.save();
      if (miniDirection(h) < 0) ctx.scale(-1, 1);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(frame, -w / 2, -frame.height * k, w, frame.height * k);
      ctx.restore();
    }

    function draw(ctx, dpr, time) {
      for (const h of list) {
        const r = radius(h);
        const ry = halfHeight(h);
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, h.x * dpr, h.y * dpr);
        let sy = 1;
        if (h.state === 'idle' || h.state === 'sleep' || h.state === 'nap') sy = 1 + 0.04 * Math.sin(time * 3 + h.id);
        if (h.state === 'air' && h.spin) {
          ctx.translate(0, -ry);
          ctx.rotate(h.t * 12 * Math.sign(h.vx || 1));
          ctx.translate(0, ry);
        }
        if (h.state === 'grumpy') sy = 0.7;
        if (h.state === 'sneeze') sy = h.t < 0.5 ? 1 + h.t * 0.5 : 0.85;
        if (h.state === 'drag') sy = 1.15;
        ctx.scale(1 / Math.sqrt(sy), sy);
        if (look.frame) {
          drawMini(ctx, h, 2 * ry);
        } else if (look.img && look.img.complete && look.img.naturalWidth) {
          const k = look.img.naturalHeight / look.img.naturalWidth;
          ctx.drawImage(look.img, -r, -2 * r * k, 2 * r, 2 * r * k);
        } else {
          ctx.lineWidth = 2; ctx.strokeStyle = look.outline; ctx.fillStyle = look.color;
          ctx.beginPath(); ctx.arc(0, -r, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          // two little round ears
          for (const side of [-1, 1]) {
            ctx.beginPath(); ctx.ellipse(side * r * 0.5, -r * 1.78, r * 0.22, r * 0.3, side * 0.35, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(0, -r, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = look.blush; ctx.globalAlpha = 0.6;
          for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * r * 0.6, -r * 0.72, r * 0.16, r * 0.09, 0, 0, Math.PI * 2); ctx.fill(); }
          ctx.globalAlpha = 1;
          eyes(ctx, h, r, time);
        }
        if (h.carry) world.drawPlate(ctx, 0, -2 * ry - 2, 0.7, h.carry.full);
        ctx.restore();
        if (h.state === 'aim') world.drawSlingshot(h.x, h.y - ry, world.mouse.x, world.mouse.y);
      }
    }

    function eyes(ctx, h, r, time) {
      const gx = Math.max(-1, Math.min(1, (world.mouse.x - h.x) / 200));
      const gy = Math.max(-1, Math.min(1, (world.mouse.y - h.y) / 200));
      for (const side of [-1, 1]) {
        const ex = side * r * 0.36; const ey = -r * 1.05;
        ctx.lineWidth = 1.5; ctx.strokeStyle = look.outline;
        if (['sleep', 'nap'].includes(h.state)) {
          ctx.beginPath(); ctx.arc(ex, ey - 1, r * 0.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); continue;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.25, h.state === 'grumpy' ? r * 0.12 : r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = look.outline;
        if (h.state === 'dizzy' || (h.state === 'air' && h.spin)) {
          ctx.beginPath();
          for (let a = 0; a < 10; a += 0.5) ctx.lineTo(ex + Math.cos(a + time * 8) * a * r * 0.025, ey + Math.sin(a + time * 8) * a * r * 0.025);
          ctx.stroke();
        } else if (h.state === 'sneeze' && h.t > 0.5) {
          ctx.beginPath(); ctx.moveTo(ex - r * 0.18, ey); ctx.lineTo(ex + r * 0.18, ey); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(ex + gx * r * 0.1, ey + gy * r * 0.12, r * 0.12, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    /* ---------- mouse ---------- */
    function at(x, y) {
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i]; const r = radius(h);
        const ry = halfHeight(h);
        if (h.state !== 'return' && Math.hypot((x - h.x) / (r + 3), (y - h.y + ry) / (ry + 3)) < 1) return h;
      }
      return null;
    }
    function grab(h) {
      // anything stacked on it comes along
      h.on = null; h.carry = null;
      grabbed = h; h.spin = false; setState(h, 'drag'); world.sound('lift');
    }
    function dragTo(h, x, y) { h.x = x; h.y = y + halfHeight(h); }
    function release(h, vx, vy) {
      grabbed = null;
      const gentle = Math.hypot(vx, vy) < 300;
      if (gentle) {
        // merge with a helper it's dropped onto, side by side
        const r = radius(h);
        const other = list.find((o) => o !== h && isFree(o) && Math.abs(o.x - h.x) < r + radius(o) * 0.6 && Math.abs(o.y - h.y) < halfHeight(h) * 2);
        if (other && other.level + h.level <= MAX && !list.some((o) => o.on && o.on.id === other.id)) {
          other.level += h.level; h.gone = true; list = list.filter((o) => !o.gone);
          setState(other, 'air'); other.vy = -300; world.sound('morph');
          return 'merged';
        }
      }
      h.vx = vx; h.vy = vy; h.spin = Math.abs(vx) > 900;
      setState(h, 'air');
      return 'thrown';
    }
    function click(h) {
      const now = performance.now();
      h.pokes = h.pokes.filter((t) => now - t < 2500); h.pokes.push(now);
      if (h.pokes.length >= 5) { h.pokes = []; setState(h, 'grumpy'); return; }
      if (['sleep', 'nap'].includes(h.state)) { setState(h, 'idle'); return; }
      if (h.state === 'aim') return;
      if (h.state === 'idle' || h.state === 'stacked') {
        if (h.state === 'stacked') { h.on = null; }
        h.vy = -330; h.vx = 0; setState(h, 'air');
        world.sound('helper');
        world.floatText('♪', h.x, h.y - halfHeight(h) * 2 - 6);
      }
    }
    function burst(h) {
      if (h.level < 2) return false;
      const n = h.level; h.level = 1;
      for (let i = 1; i < n; i++) {
        const o = { ...h, id: nextId++, level: 1, pokes: [], on: null };
        o.vx = (i / n - 0.5) * 900; o.vy = -500 - Math.random() * 200; o.state = 'air'; o.t = 0; o.spin = true;
        list.push(o);
      }
      h.vy = -500; setState(h, 'air');
      world.sound('puff');
      return true;
    }

    function recall(h, keepCarry) { h.on = null; if (!keepCarry) h.carry = null; setState(h, 'return'); }
    function recallAll() { list.forEach((h) => { if (!h.carry) recall(h); }); }

    function aim(h) { setState(h, 'aim'); }
    function fire(h) {
      const r = halfHeight(h);
      const dx = h.x - world.mouse.x; const dy = (h.y - r) - world.mouse.y;
      h.vx = Math.max(-2600, Math.min(2600, dx * 9)); h.vy = Math.max(-2600, Math.min(2600, dy * 9));
      h.spin = true; setState(h, 'air'); world.sound('whee');
    }
    function sneeze(h) { h.facing = Math.sign(world.pet.x - h.x) || 1; setState(h, 'sneeze'); }

    // a helper brings something (the plate) next to the pet
    function deliver(tx, gy, onArrive) {
      let h = list.find((o) => isFree(o) && !o.on);
      if (!h) { h = spawn(); }
      h.on = null; h.carry = { full: true, tx, gy, onArrive };
      setState(h, 'carry'); h.vy = -10;
      return h;
    }
    function takeAway(h) { if (h && list.includes(h)) { h.carry = { full: false }; recall(h, true); } }

    return {
      update, draw, at, grab, dragTo, release, click, burst, recall, recallAll, aim, fire, sneeze,
      deliver, takeAway, setLook,
      setTarget(n) { target = Math.max(0, Math.min(MAX, n)); },
      get target() { return target; },
      count: () => list.filter((h) => h.state !== 'return').length,
      list: () => list,
      isAiming: () => list.find((h) => h.state === 'aim') || null,
      MAX,
    };
  };
}());
