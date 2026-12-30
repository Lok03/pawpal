// Things the pet uses: cushion, plate, microphone, wings, keyboard, the petting
// hand, music notes, hearts and the little clouds above its head. All are drawn
// in code; a pet can swap any of them for its own picture via "props" in
// pet.json: { "cushion": "cushion.png", "plate": "plate.png", ... }.
// Everything here draws in screen (CSS px) coordinates.
/* global window, Image */
(function () {
  const INK = '#3B2A1E';
  const imgs = {};

  function rounded(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function custom(ctx, name, cx, bottom, width) {
    const img = imgs[name];
    if (!img || !img.complete || !img.naturalWidth) return false;
    const h = width * (img.naturalHeight / img.naturalWidth);
    ctx.drawImage(img, cx - width / 2, bottom - h, width, h);
    return true;
  }

  window.Props = {
    load(map, baseUrl) {
      for (const k of Object.keys(imgs)) delete imgs[k];
      for (const [k, f] of Object.entries(map || {})) { const i = new Image(); i.src = baseUrl + f; imgs[k] = i; }
    },

    shadow(ctx, x, y, width, altitude) {
      const fade = Math.max(0, 1 - altitude / 175);
      if (!fade || !width) return;
      ctx.save();
      ctx.translate(x,y-1);
      ctx.scale(width*(1.2-0.2*fade), Math.max(2,width*0.17));
      const g = ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0, 'rgba(63,34,28,' + 0.32*fade + ')');
      g.addColorStop(1, 'rgba(63,34,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    },

    // k: 0 = hidden in the floor, 1 = fully up
    cushion(ctx, x, floor, w, k) {
      if (k <= 0) return;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 1.5);
      const cw = w * 1.5; const ch = 24 * (w / 110);
      const y = floor + ch * (1 - k) * 0.8;
      if (!custom(ctx, 'cushion', x, y + ch * 0.35, cw)) {
        ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.fillStyle = '#E9D79A';
        ctx.beginPath(); ctx.ellipse(x, y, cw / 2, ch / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(x, y + 1, cw / 2 - 8, ch / 2 - 5, 0, 0.15, Math.PI - 0.15); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    },

    plate(ctx, x, y, s, full) {
      ctx.save();
      if (!custom(ctx, full ? 'plate' : 'plateEmpty', x, y + 6 * s, 56 * s) && !(!full && custom(ctx, 'plate', x, y + 6 * s, 56 * s))) {
        ctx.lineWidth = 2; ctx.strokeStyle = INK;
        if (full) {
          ctx.fillStyle = '#F3A65A';
          ctx.beginPath(); ctx.ellipse(x, y - 4 * s, 15 * s, 9 * s, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#7BC67E';
          ctx.beginPath(); ctx.arc(x + 8 * s, y - 9 * s, 3.5 * s, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.ellipse(x, y, 28 * s, 7 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(x, y - 1, 18 * s, 3.5 * s, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    },

    mic(ctx, x, y, s, ang) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      if (!custom(ctx, 'mic', 0, 22 * s, 22 * s)) {
        ctx.lineWidth = 2; ctx.strokeStyle = INK;
        ctx.fillStyle = '#555'; rounded(ctx, -3 * s, 0, 6 * s, 24 * s, 3 * s); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#BFC5CC'; ctx.beginPath(); ctx.arc(0, -4 * s, 8 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    },

    // flap: -1..1
    wings(ctx, x, y, s, flap) {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(x + side * 14 * s, y);
        ctx.rotate(side * (-0.5 + flap * 0.6));
        ctx.scale(side, 1);
        if (!custom(ctx, 'wing', 22 * s, 10 * s, 44 * s)) {
          ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(26 * s, -34 * s, 50 * s, -16 * s);
          ctx.quadraticCurveTo(38 * s, -6 * s, 44 * s, 2 * s);
          ctx.quadraticCurveTo(30 * s, 0, 34 * s, 10 * s);
          ctx.quadraticCurveTo(16 * s, 8 * s, 0, 0);
          ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
    },

    // lit: array of key indexes that are pressed right now
    keyboard(ctx, x, y, s, lit) {
      ctx.save();
      const w = 92 * s; const h = 30 * s;
      if (!custom(ctx, 'keyboard', x, y, w)) {
        ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.fillStyle = '#F4EFE6';
        rounded(ctx, x - w / 2, y - h, w, h, 5 * s); ctx.fill(); ctx.stroke();
        const cols = 10; const rows = 3; const kw = (w - 8 * s) / cols; const kh = (h - 8 * s) / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const i = r * cols + c;
            ctx.fillStyle = lit.includes(i) ? '#FF9D73' : r === 0 ? '#FFDDC7' : '#FFFCF6';
            rounded(ctx, x - w / 2 + 4 * s + c * kw + 1, y - h + 4 * s + r * kh + 1, kw - 2, kh - 2, 2);
            ctx.fill(); ctx.lineWidth = 1; ctx.stroke();
          }
        }
      }
      ctx.restore();
    },

    hand(ctx, x, y, pressing) {
      ctx.save();
      ctx.font = `${pressing ? 30 : 34}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🖐️', x, y);
      ctx.restore();
    },

    // floating symbols: notes, hearts, sparkles, sweat drops…
    float(ctx, text, x, y, size, alpha, color = INK) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = color;
      ctx.font = `700 ${size}px -apple-system, "Apple Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(text, x, y);
      ctx.restore();
    },

    // a little cloud with text, used for pinned to-dos and countdowns
    cloud(ctx, x, y, text) {
      ctx.save();
      ctx.font = '600 12px -apple-system, "PingFang SC", sans-serif';
      const w = Math.min(220, ctx.measureText(text).width + 26); const h = 26;
      ctx.fillStyle = 'rgba(255,253,247,0.95)'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      ctx.beginPath();
      const l = x - w / 2; const t = y - h;
      ctx.moveTo(l + 12, t + h);
      ctx.arc(l + 12, t + h - 12, 12, Math.PI / 2, Math.PI * 1.5);
      ctx.arc(l + w * 0.35, t + 9, 11, Math.PI, Math.PI * 2);
      ctx.arc(l + w * 0.65, t + 9, 11, Math.PI, Math.PI * 2);
      ctx.arc(l + w - 12, t + h - 12, 12, Math.PI * 1.5, Math.PI / 2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let s = text;
      while (ctx.measureText(s).width > w - 18 && s.length > 2) s = s.slice(0, -2);
      if (s !== text) s += '…';
      ctx.fillText(s, x, t + h / 2 + 2);
      ctx.restore();
    },

    slingshot(ctx, x0, y0, x1, y1) {
      ctx.save();
      ctx.strokeStyle = '#7A5230'; ctx.lineWidth = 3; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(120,200,160,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x0, y0 + 16, 18, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    },
  };
}());
