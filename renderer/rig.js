// Local joint coordinates on the supplied front drawings. Feet stay on the
// baseline while the hips shift, the neck turns and each ear trails its root.
(function () {
  function create() {
    const nodes = {};
    function spring(key,goal,dt,k,d) {
      const n=nodes[key] ||= {x:0,v:0};
      for(let t=dt;t>0;t-=1/120) {
        const h=Math.min(t,1/120);
        n.v+=((goal-n.x)*k-d*n.v)*h;
        n.x+=n.v*h;
      }
      return n.x;
    }
    return function advance(dt,time,state,head,velocity,typing) {
      const rest=['idle','tilt','type','eat','sing','read','dance','stretch','clean','fish'].includes(state);
      const weight=spring('hips',rest?Math.sin(time*1.08)*1.6+head.x*1.8:0,dt,38,11);
      const shoulder=spring('shoulder',weight*1.4+Math.sin(time*2.26)*0.5,dt,70,14);
      const drive=-head.vx*0.025+Math.max(-0.12,Math.min(0.12,velocity/6000));
      const ears=[spring('l',drive+0.04*Math.sin(time*1.83),dt,103,10),spring('r',drive-0.032*Math.sin(time*1.67),dt,86,9)];
      const work=spring('work',state==='type'?1:0,dt,175,23);
      const reach=['type','eat','sing','read','dance','stretch','fish','clean','climb'].includes(state);
      const hands=Math.min(1,Math.max(0,spring('hands',reach?1:0,dt,195,24)));
      return {weight,shoulder,ears,hands,work:Math.min(1,Math.max(0,work)),tap:spring('tap',typing,dt,280,25)};
    };
  }

  function paint(c,frame,cfg,h,p,arms=false) {
    const k=h/frame.height, w=k*frame.width, bunny=!!cfg.ears;
    const neck=cfg.neck.y*k-h, hips=(bunny?304:303)*k-h;
    const {weight,shoulder,ears}=p.rig;
    // Clip source rectangles before transforming them around their pivots.
    function layer(left,top,right,bottom,x,y,angle,dx=0) {
      c.save(); c.translate(x+dx,y); c.rotate(angle); c.translate(-x,-y);
      c.beginPath();c.rect(left,top,right-left,bottom-top);c.clip();
      c.drawImage(frame,-w/2,-h,w,h); c.restore();
    }
    for(const side of [-1,1]) {
      const foot=side*(bunny?12:9);
      layer(side<0?-w:0,hips-1,side<0?0:w,1,foot,0,weight/(-hips));
    }
    layer(-w,neck-5,w,hips+2,0,hips,(shoulder-weight)/(hips-neck),weight);
    c.save();
    c.translate(shoulder,neck);
    c.rotate(Math.min(0.115,Math.max(-0.115,p.roll*p.facing*0.58+(p.headTilt||0)*0.6)));
    c.translate(0,-neck);
    const earBase=cfg.ears*k-h;
    if(bunny) {
      for(const side of [-1,1]){
        const root=side*w*0.24;
        layer(side<0?-w:0,-h-8,side<0?0:w,earBase+2,root,earBase,Math.min(0.12,Math.max(-0.12,ears[side<0?0:1])));
      }
    }
    c.beginPath(); c.rect(-w,bunny?earBase-1:-h-9,w*2,bunny?neck-earBase+2:neck+h+10);c.clip();
    const face={turn:{x:p.turn.x*p.facing*(arms?0.3:0.8),y:p.turn.y*(arms?0.42:0.85)},
      gaze:{x:p.gaze.x*p.facing,y:p.gaze.y},open:p.open,roll:0,ear:0,breath:0};
    if(!drawFace(c,frame,-w/2,-h,w,h,cfg,face)) c.drawImage(frame,-w/2,-h,w,h);
    c.restore();
  }
  window.PetRig={create,paint};
}());
