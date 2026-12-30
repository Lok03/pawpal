// Articulated foreground for the two supplied front views. Coordinates are in
// each original drawing, then scaled once so the feet stay on the desktop.
(function () {
  const clamp = x => Math.max(0, Math.min(1, x));
  function ease(x) { x = clamp(x); return x * x * (3 - 2 * x); }
  function oval(c, x, y, w, h, color, edge) {
    c.beginPath(); c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
    c.fillStyle = color; c.fill();
    if (edge) { c.strokeStyle = edge; c.lineWidth = 1.2; c.stroke(); }
  }
  function cake(c, x, y, i, size = 1) {
    if (size < 0.01) return;
    c.save(); c.translate(x,y); c.scale(size,size);
    oval(c, 0, 0, 5.6, 4.7, ['#ffc0ae','#bad994','#ffe1a0'][i % 3], '#9d5942');
    oval(c, -1.5,-2,2,0.9,'#fff4dc');
    c.restore();
  }

  function arm(c, frame, bunny, side, x, y, shoulder) {
    const sx = side * (bunny ? 19 : 18);
    const elbow = side * (bunny ? 28 : 29);
    const width = bunny ? 15 : 12;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(sx, shoulder);
    c.quadraticCurveTo(elbow, Math.max(shoulder + 7, y + 4), x, y);
    for (const [w, color] of [[width + 2,'#814b36'],[width,'#d19075'],[width - 3,'#edbaa0'],[width - 6,'#f3c9b3']]) {
      c.strokeStyle = color; c.lineWidth = w; c.stroke();
    }
    // Use the actual painted fingers and paws from the original artwork.
    c.save(); c.translate(x,y);
    if (side < 0) c.scale(-1,1);
    const r = bunny ? 8.5 : 5.6;
    c.beginPath(); c.ellipse(0,0,r,r * 0.93,0,0,Math.PI * 2); c.clip();
    if (bunny) c.drawImage(frame, 123,257,43,40, -r,-r,r*2,r*2);
    else c.drawImage(frame, 151,302,30,29, -r,-r,r*2,r*2);
    c.restore();
  }

  window.drawActivity = function(c, p, frame, cfg, height) {
    const bunny = !!cfg.ears;
    const k = height / frame.height;
    const w = frame.width * k;
    const eating = p.state === 'eat';
    const singing = p.state === 'sing';
    const t = eating ? p.meal.t : p.t;
    const cycle = Math.max(0, t - 0.4);
    const phase = cycle % 1;
    const bite = Math.floor(cycle);
    const lift = eating && bite < 5 ? ease(phase / 0.54) * (1 - ease((phase - 0.54) / 0.4)) : 0;
    const chew = eating && bite < 5 && phase > 0.54 ? Math.sin((phase - 0.54) * 21) ** 2 : 0;
    const beat = Math.sin(t * 6.4);
    const tap = Math.max(...p.hands);
    const nod = eating ? lift * 2 + chew : singing ? beat * 1.7 : tap * 1.3;
    const mouth = (bunny ? 201 : 170) * k - height + nod;
    const shoulder = (bunny ? 260 : 247) * k - height;
    const lap = (bunny ? 282 : 293) * k - height;
    const lean = singing ? Math.sin(t * 3.2) * 0.058 : 0;
    c.save();
    c.rotate(lean);
    c.save();
    // Conceal the resting arms while preserving the legs and head.
    c.beginPath();
    c.moveTo(-w,-height-22);
    c.lineTo(w,-height-22);
    c.lineTo(w,shoulder);
    c.lineTo(bunny ? 20 : 38,shoulder);
    c.quadraticCurveTo(bunny ? 17 : 34,shoulder+11,17,shoulder+18);
    c.lineTo(bunny ? 25 : 17, bunny ? -8 : -38);
    c.lineTo(w,bunny ? -8 : -38);
    c.lineTo(w,4);
    c.lineTo(-w,4);
    c.lineTo(-w,bunny ? -8 : -38);
    c.lineTo(bunny ? -25 : -17,bunny ? -8 : -38);
    c.lineTo(-17,shoulder+18);
    c.quadraticCurveTo(bunny ? -17 : -34,shoulder+11,bunny ? -20 : -38,shoulder);
    c.lineTo(-w,shoulder);
    c.closePath();
    c.clip();
    const dh = height - nod + Math.sin(p.time*2.5)*0.75;
    if (!drawFace(c,frame,-w/2,-dh,w,dh,cfg,{
      turn:{x:p.turn.x*p.facing*0.3,y:p.turn.y*0.42}, gaze:{x:p.gaze.x*p.facing,y:p.gaze.y},
      open:p.open, roll:p.roll*p.facing*0.45 + (singing ? beat*0.06 : 0),
      ear:p.ear + (singing ? beat*0.05 : nod*0.018), breath:Math.sin(p.time*2.5),
    })) c.drawImage(frame,-w/2,-dh,w,dh);
    c.restore();
    if (bunny) {
      // Knit front panel behind the moving paws.
      oval(c, 0, lap - 2, 20, 11, '#e4ad91');
      for(let i=-12;i<=12;i+=4) oval(c,i,lap-2,0.65,7,'#edbfa8');
    }
    if (singing || chew>0.2) {
      const opening=singing ? (beat+1)*0.5 : chew;
      oval(c,bunny?2:3,mouth,3.1,0.55+opening*2.1,'#763c36');
      if (opening>0.5) oval(c,bunny?2:3,mouth+1,1.8,0.8,'#ee9384');
    }
    if (singing) {
      arm(c,frame,bunny,-1,-30,shoulder-6+beat*8,shoulder);
      const mx = 10 + 2 * beat;
      Props.mic(c,mx,mouth+5,0.76,0.26);
      arm(c,frame,bunny,1,mx-3,mouth+15,shoulder);
    } else if (eating) {
      const start = ease(t / 0.4), end = ease((t - 5.42) / 0.58);
      const carried = start - end;
      const x = p.meal.offset * (1-carried);
      const y = lap * carried - (p.meal.handoff || 0)*(1-start) - 8 * Math.sin(Math.PI * carried);
      Props.plate(c,x,y,0.7+0.3*start,false);
      for (let i=0;i<5;i++) {
        if (i < p.meal.bites || (i === bite && lift > 0)) continue;
        cake(c,x+(i-2)*8,y-4-(i%2)*4,i);
      }
      const side = bite % 2 ? -1 : 1;
      const px = (bite-2)*8*(1-lift) + side*3*lift;
      const py = lap-5 + (mouth-lap+5)*lift;
      arm(c,frame,bunny,-side,-side*23,lap+1,shoulder);
      arm(c,frame,bunny,side,side*20*(1-lift)+(px+side*7)*lift,py+6,shoulder);
      if (lift > 0 && phase < 0.54) cake(c,px,py,bite,1-ease((phase-0.44)/0.1));
    } else {
      const rise = ease(t / 0.18);
      const bottom = lap + 15 + (1-rise)*14;
      c.save(); c.globalAlpha = rise;
      Props.keyboard(c,0,bottom,0.82,p.lit);
      c.restore();
      for(let i=0;i<2;i++) {
        const key = p.keys[i], side = i ? 1 : -1;
        const x = (key%10-4.5)*6.89;
        const y = bottom-18+Math.floor(key/10)*6;
        const press = Math.sin(Math.PI * Math.pow(p.hands[i], 2));
        arm(c,frame,bunny,side,side*15+(x-side*15)*press,lap-9+(y-lap+9)*press,shoulder);
      }
    }
    c.restore();
  };
}());
