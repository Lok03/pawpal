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

  // A four-second spread: three lines of text, then a page lifting over the spine.
  function storybook(c, t, lap, reach) {
    const turn = t < 8 ? ease(((t%4)-3.3)/0.7) : 0;
    const curl = Math.sin(turn*Math.PI);
    const show = ease(t/0.45)*ease((12-t)/0.45);
    const y = lap-5 + Math.sin(t*2)*0.8 + (1-show)*14;
    c.save();
    c.translate(0,y);
    c.scale(show,show);
    c.lineJoin = 'round';
    function leaf(x, top, bottom, fill, edge, bend) {
      c.beginPath(); c.moveTo(0,top);
      c.quadraticCurveTo(x/2,top-6-bend,x,top-4-bend);
      c.lineTo(x,bottom-4-bend);
      c.quadraticCurveTo(x/2,bottom-6-bend,0,bottom);
      c.closePath(); c.fillStyle=fill; c.fill();
      c.strokeStyle=edge; c.lineWidth=1; c.stroke();
    }
    for (const side of [-1,1]) {
      c.save(); c.scale(side,1);
      leaf(26,-9,16,'#448782','#533c38',0);
      leaf(24,-11,13,'#efd6ab','#936347',0);
      leaf(23,-12,11,'#fff5d9','#bc9467',0);
      c.strokeStyle='#c19b75'; c.lineWidth=1.1;
      for (let i=0;i<3;i++) {
        c.beginPath(); c.moveTo(4,2+i*3); c.lineTo(i===2?12:18,i*3); c.stroke();
      }
      if (side===1) {
        oval(c,11,-7,3,3,'#f5b658');
        oval(c,15,-6,2,1.5,'#eba092');
      } else {
        oval(c,12,-7,3,3,'#8eb6a0');
        oval(c,9,-8,2,2,'#5e9689');
      }
      c.restore();
    }
    if (turn>0 && turn<1) leaf(23*Math.cos(turn*Math.PI),-12,11,'#fff9e5','#cba57b',10*curl);
    c.restore();
    reach(-1,-24,y+4);
    reach(1,24-16*curl,y+4-11*curl);
  }

  window.drawActivity = function(c, p, frame, cfg, height) {
    const bunny = !!cfg.ears;
    const k = height / frame.height;
    const w = frame.width * k;
    const eating = p.state === 'eat';
    const singing = p.state === 'sing';
    const t = eating ? p.meal.t : p.t;
    const {lift,chew}=eating?Kitchen.pose(p.meal):{lift:0,chew:0};
    const beat = Math.sin(t * 6.4);
    const tap = p.rig.tap;
    const nod = eating ? lift * 2 + chew : singing ? beat * 1.7 : p.state === 'read' ? 1.8 + Math.sin(t*1.57) : tap * 1.3;
    const mouth = (bunny ? 201 : 170) * k - height + nod;
    const shoulder = (bunny ? 260 : 247) * k - height;
    const lap = (bunny ? 282 : 293) * k - height;
    function reach(side,x,y){
      const restX=side*(bunny?9:21),restY=lap+(bunny?-2:7);
      const amount=p.rig.hands??1;
      arm(c,frame,bunny,side,restX+(x-restX)*amount,restY+(y-restY)*amount,shoulder);
    }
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
    PetRig.paint(c,frame,cfg,dh,p,true);
    c.restore();
    if (bunny) {
      // Knit front panel behind the moving paws.
      oval(c, 0, lap - 2, 20, 11, '#e4ad91');
      for(let i=-12;i<=12;i+=4) oval(c,i,lap-2,0.65,7,'#edbfa8');
    }
    if(chew>0.1 || (eating && p.meal.kind==='tea' && lift>0.7)){
      c.save();c.globalAlpha=0.24*(chew+lift);
      for(const side of [-1,1])oval(c,side*15,mouth-1,5+chew*1.5,3+chew,'#ff7e84');
      c.restore();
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
    } else if (p.state === 'dance') {
      const swing = Math.sin(p.time*7);
      const chorus = Math.sin(p.time*3.5);
      for (const side of [-1,1]) {
        const lift = (1+side*swing)*0.5;
        reach(side,side*(26+9*lift+4*chorus),shoulder+11-26*lift);
      }
    } else if (p.state === 'read') {
      storybook(c,t,lap,reach);
    } else if (eating) {
      Kitchen.serve(c,p.meal,lap,mouth,reach);
    } else if(p.state==='settle'){
      for(const side of [-1,1])reach(side,side*16,lap-7);
    } else if (p.state==='stretch') {
      const reach=Math.sin(Math.PI*Math.min(1,t/1.25))**2;
      for(const side of [-1,1]) arm(c,frame,bunny,side,side*(16+20*reach),lap-reach*45,shoulder);
    } else if (p.state==='clean' || p.state==='fish' || p.state==='climb') {
      const side=p.facing;
      const reach=p.state==='climb'?Math.sin(t*15):Math.sin(t*5);
      const x=side*(34+9*reach),y=shoulder-9+12*Math.cos(t*5);
      arm(c,frame,bunny,-side,-side*24,p.state==='climb'?shoulder+16*reach:lap,shoulder);
      if(p.state==='clean'){
        c.fillStyle='#88cbbd';c.fillRect(x-10,y-8,20,16);
        c.fillStyle='#effff5';c.fillRect(x-8,y-5,16,2);
      }
      if(p.state==='fish'){
        c.beginPath();c.moveTo(x,y);c.lineTo(x+side*20,y-40);c.strokeStyle='#865133';c.lineWidth=3;c.stroke();
        c.beginPath();c.moveTo(x+side*20,y-40);c.quadraticCurveTo(x+side*46,y-5,p.pointer.x,p.pointer.y);
        c.strokeStyle='#635056';c.lineWidth=1;c.stroke();
        oval(c,p.pointer.x,p.pointer.y,3,4,'#ff8659','#713e30');
      }
      arm(c,frame,bunny,side,x,y,shoulder);
    } else {
      const rise=p.rig.work;
      const bottom = lap + 15 + (1-rise)*14;
      c.save(); c.globalAlpha = rise;
      Props.keyboard(c,0,bottom,0.82,p.lit);
      c.restore();
      for(let i=0;i<2;i++) {
        const key = p.keys[i], side = i ? 1 : -1;
        const x = (key%10-4.5)*6.89;
        const y = bottom-18+Math.floor(key/10)*6;
        const press = Math.sin(Math.PI * Math.pow(p.hands[i], 2));
        reach(side,side*15+(x-side*15)*press,lap-9+(y-lap+9)*press);
      }
      // Hinged laptop lid, seen from behind, with a small paw emblem.
      c.save(); c.translate(0,bottom+2); c.scale(1,Math.max(0.01,rise));
      c.beginPath();c.roundRect(-38,-22,76,23,4);c.fillStyle='#a3b3be';c.fill();
      c.lineWidth=1.5;c.strokeStyle='#434856';c.stroke();
      c.fillStyle='#dce5eb';c.fillRect(-34,-20,68,1.2);
      oval(c,0,-9,4,3,'#f5fbff');
      for(const i of [-1,0,1]) oval(c,i*4,-14+Math.abs(i),1.4,1.7,'#f5fbff');
      if(p.lit.length) oval(c,31,-4,1.5,1,'#a1ffbe');
      c.restore();
    }
    c.restore();
  };
}());
