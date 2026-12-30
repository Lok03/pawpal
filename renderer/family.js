// Short social routines share the helpers' normal movement and collision rules.
(function () {
  const traits = ['Clingy','Curious','Sleepy','Energetic','Naughty','Caring'];
  const duration = { tower:12,slide:10,football:14,pile:13, hug: 8, parade: 16, pairs: 12, hide: 9, play: 12, ride: 9, dance: 12 };
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  window.createFamily = function(world) {
    let mode = '', remaining = 0, next = 18, previous = '', elapsed = 0;
    function start(name) {
      mode = name;
      remaining = duration[name] || 0;
      next = 24 + Math.random()*24;
    }
    function tick(dt,list) {
      elapsed += dt;
      const p = world.pet;
      if (world.quiet()) {
        mode = ''; remaining = 0; previous = p.state;
        list.forEach((h,i)=>{ h.slot=i; h.sway=0; h.copy=null; h.curl=0; });
        return;
      }
      remaining -= dt;
      if (remaining <= 0) mode = '';
      if (previous !== p.state) {
        if (!mode && (p.state === 'happy' || p.state === 'pet')) start('hug');
        if (['jump','tilt','sing','happy'].includes(p.state)) {
          list.forEach((h,i) => { h.copy = p.state; h.delay = 0.16 + i*0.12; });
        }
        previous = p.state;
      }
      if(p.state==='drag') { mode='hide';remaining=4; }
      if (p.meal || ['sleep','yawn','peek','edgewalk','fly'].includes(p.state)) mode = '';
      if (!mode && p.state === 'idle' && !p.meal && list.length > 1 && !world.still()) {
        next -= dt * world.activity();
        if (next < 0) start(['pairs','hide','play','ride'][Math.floor(Math.random()*4)]);
      }
      list.forEach((h,i) => {
        h.trait ||= traits[(h.id-1)%traits.length];
        h.slot = i;
        h.delay -= dt;
        h.sway = (p.state === 'sing' || mode === 'dance' || world.dancing()) ? Math.sin(elapsed*7-i*0.7)*0.14
          : h.copy === 'tilt' && h.delay < 0 && h.delay > -2 ? Math.sin(-h.delay*Math.PI)*0.21 : 0;
        if (world.home() && !mode && i%6===1) h.sway = Math.sin(elapsed*6)*0.1;
        if (mode==='football' && i===0) h.curl=1;
        if (h.curl > 0) h.curl -= dt;
        if (p.ball || p.state === 'sleep') h.curl = 0;
      });
    }
    function destination(h,list) {
      const p=world.pet, i=h.slot, side=i%2 ? 1 : -1, rank=Math.floor(i/2);
      const s=world.scale(), gap=36*s, edge=world.halfW();
      const sc=world.screen(), limit=x=>clamp(x,sc.left+16*s,sc.right-16*s);
      const beside=(distance)=>limit(p.x + side*(distance+rank*gap));
      if (h.snack>0) return limit(p.x+side*210*s);
      if (mode==='tower') return limit(p.x+edge+22*s);
      if (mode==='slide') return limit(p.x+side*edge);
      if (mode==='pile') return limit(p.x+edge+(10+16*i)*s);
      if (mode==='football') return limit(p.x+(i===0?Math.sin(elapsed*2)*100:side*(107+rank*36))*s);
      if (p.meal || p.state === 'type') return beside(edge+gap);
      if (mode === 'parade' || (p.state === 'walk' && !mode)) return limit(p.x-p.facing*(edge+(i+0.65)*gap));
      if (mode === 'hug' || mode === 'dance' || p.state === 'sing') return beside(edge*0.44+6*s);
      if (mode === 'pairs') {
        const dir=rank%2 ? -1 : 1;
        const center=clamp(p.x+dir*(edge+gap+Math.floor(rank/2)*gap*2),sc.left+32*s,sc.right-32*s);
        return center+side*13*s;
      }
      if (mode === 'hide') return beside(edge*(0.16+0.64*Math.sin(elapsed*1.7+i)**2));
      if (mode === 'ride' && i===0) return p.x;
      if (mode === 'play') return limit(p.x+Math.sin(elapsed*1.5+i*1.8)*145*s);
      if (world.home() && !mode) return world.home().spots[i%6]+(i>=6?18*s:0);
      if (h.trait === 'Clingy') return beside(edge+14*s);
      if (h.trait === 'Curious' && Math.abs(world.mouse.x-p.x)<340*s) return limit(world.mouse.x+side*30*s);
      if (h.trait === 'Naughty' && list.length>1) return limit(list[(i+1)%list.length].x+side*26*s);
      return limit(p.x+h.home);
    }
    function idle(h,list,hop,setState) {
      const p=world.pet;
      if (h.gy!=null || (world.still() && !mode) || list.some(o=>o.on?.id===h.id)) return false;
      if (h.copy && h.delay<=0 && ['jump','happy'].includes(h.copy)) {
        h.copy=null; hop(h,h.x,1.12); return true;
      }
      const friend=list.find(o=>o.state==='dizzy' && o!==h);
      if (friend && (h.trait==='Caring' || h.slot===0)) {
        if (Math.abs(friend.x-h.x)<44*world.scale()) {
          setState(friend,'idle'); world.floatText('♥',friend.x,friend.y-50*world.scale());
        } else hop(h,friend.x,1.2);
        return true;
      }
      if (mode==='play' && h.t>0.15 && h.slot%2===0) {
        const friend=list[h.slot+1];
        if (friend?.state==='idle' && Math.abs(friend.x-h.x)<38*world.scale() && !friend.carry) {
          const dx=friend.x<h.x?-110:110;
          hop(friend,friend.x+dx,1.1); hop(h,h.x-dx,0.95);
          world.floatText('✦',h.x,h.y-50*world.scale());
          return true;
        }
      }
      const active = h.snack>0 || mode || p.state==='walk' || p.state==='sing' || p.state==='type' || p.meal || world.home();
      if (!active) return false;
      const x=destination(h,list);
      if (Math.abs(x-h.x)>9*world.scale() && h.t>0.08) {
        hop(h,x,mode==='play'?1.25:0.92);
        h.vx=clamp((x-h.x)*1200/Math.abs(h.vy),-320,320);
      } else if (mode==='tower' && h.slot>0 && h.slot<6 && h.t>0.2) {
        const base=list[h.slot-1];
        if (base && ['idle','stacked'].includes(base.state) && Math.abs(base.x-h.x)<18*world.scale()
            && base.y>world.screen().top+100*world.scale() && !list.some(o=>o.on?.id===base.id)) {
          h.launchX=h.x;h.launchY=h.y;h.towerBase=base.id;setState(h,'mount');
        }
      } else if(mode==='slide' && h.t>0.5+h.slot*0.6 && !p.ball && !p.perch) {
        h.launchX=h.x;h.launchY=h.y;setState(h,'slide');
      } else if(mode==='pile' && h.t>0.4) {
        setState(h,'nap');
      } else if(mode==='ride' && h.slot===0 && Math.abs(h.x-p.x)<12 && !p.perch) {
        h.autoRide=true; h.launchX=h.x; h.launchY=h.y; setState(h,'ride');
      } else if (mode==='hug' && !h.hugged && Math.abs(x-h.x)<12) {
        h.hugged=true; world.floatText('♥',h.x,h.y-52*world.scale());
      } else if (world.home() && !mode && !p.meal && p.state==='idle' && h.t>3) {
        if ([0,5].includes(h.slot%6)) setState(h,'nap');
        else if (h.slot%6===4) hop(h,h.x,1.3);
      }
      return true;
    }
    return {tick,start,idle,destination, get mode(){return mode;},traits};
  };
}());
