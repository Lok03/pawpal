// The room is anchored to the floor. Only the six furnishings capture clicks.
(function () {
  const seats = [-207,-142,-77,77,142,207];
  const actions = ['sleep','dance','eat','type','play','hug'];
  const brown = '#774534';
  function box(c,x,y,w,h,r,color,edge=brown) {
    c.beginPath(); c.roundRect(x,y,w,h,r);
    c.fillStyle=color; c.fill();
    if(edge){ c.lineWidth=1.6; c.strokeStyle=edge; c.stroke(); }
  }
  function dot(c,x,y,r,color) {
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function furniture(c,i,t,active) {
    const wood='#e2a571', cream='#fff1ce', rose='#ef9a86', green='#77b4a6';
    c.save(); c.translate(seats[i],-5);
    if(active) box(c,-30,-61,60,65,12,'#fff6da',null);
    if(i===0) {
      for (const x of [-16,8]) box(c,x,-43,10,28,5,cream);
      box(c,-27,-25,54,25,12,wood);box(c,-24,-27,48,14,7,cream);
      dot(c,-6,-10,1.8,brown);dot(c,6,-10,1.8,brown);
    } else if(i===1) {
      box(c,-27,-12,54,12,4,wood);
      box(c,-25,-48,50,36,7,brown);box(c,-21,-44,34,27,5,'#37546a');
      for(let j=0;j<5;j++) box(c,-18+j*6,-20,3,-5-14*Math.sin(t*3+j)**2,1,cream,null);
      dot(c,18,-34,2,rose);dot(c,18,-26,2,cream);
    } else if(i===2 || i===3) {
      for(const x of [-21,15]) box(c,x,-23,6,23,2,wood);
      box(c,-28,-27,56,8,3,wood);
      if(i===2) Props.plate(c,0,-31,0.77,true);
      else {
        box(c,-19,-54,38,24,4,green);box(c,-15,-50,30,16,2,'#395269');
        box(c,-22,-32,44,5,2,cream);
        for(let j=0;j<3;j++)box(c,-12,-47+j*5,8+(j+Math.floor(t))%3*6,2,1,cream,null);
      }
    } else if(i===4) {
      dot(c,-11,-28+Math.sin(t*4)*2,10,rose);box(c,1,-39,16,17,3,green);
      box(c,-24,-26,48,26,6,wood);box(c,-27,-28,54,7,3,cream);
      dot(c,0,-13,4,cream);
    } else {
      box(c,-24,-38,48,35,10,green);
      box(c,-20,-24,40,16,6,cream);
      for(const x of [-28,16])box(c,x,-27,12,26,6,green);
      box(c,-23,-12,46,11,4,green);
    }
    c.restore();
  }
  window.createHome = function(sc, x, scale) {
    const s=Math.min(scale,1.5,(sc.right-sc.left-16)/500);
    const cx=Math.max(sc.left+250*s,Math.min(sc.right-250*s,x));
    return {
      cx, spots:seats.map(offset=>cx+offset*s),
      hit(px,py) {
        if(py<sc.floor-65*s || py>sc.floor+2) return null;
        return actions[seats.findIndex(offset=>Math.abs(px-cx-offset*s)<29*s)] || null;
      },
      draw(c,t,mouse) {
        c.save(); c.translate(cx,sc.floor); c.scale(s,s);
        box(c,-245,-113,490,112,20,'#f9dbb4');
        box(c,-239,-107,478,97,16,'#ffefd7',null);
        for(let j=-220;j<=220;j+=20)box(c,j,-103,3,89,1,'#f6ddc1',null);
        box(c,-248,-12,496,15,7,'#c48159');
        for(const x of [-166,166]) {
          box(c,x-39,-99,78,37,8,'#86b9c3');
          dot(c,x+20,-85,8,'#ffe5a5');
          box(c,x-32,-80,26,5,2,'#ffffff',null);
          box(c,x-2,-98,4,35,1,'#fff1dc',null);
          box(c,x-41,-65,82,6,3,'#dfa375');
        }
        const hover=this.hit(mouse.x,mouse.y);
        actions.forEach((a,i)=>furniture(c,i,t,hover===a));
        c.restore();
      }
    };
  };

  window.drawOutfit = function(c,style,h,t) {
    if(!style || style==='plain')return;
    c.save();c.translate(0,-h);c.scale(h/150,h/150);
    if(style==='rain') {
      box(c,-20,-6,40,20,10,'#ffcd56');box(c,-29,7,58,8,4,'#ffde85');
      for(let i=0;i<4;i++)dot(c,-30+i*20,((t*26+11*i)%29)-23,1.7,'#83caef');
    } else if(style==='sun') {
      box(c,-24,-5,48,19,9,'#f4c37d');box(c,-31,9,62,7,4,'#ffdb95');
      box(c,-23,4,46,5,1,'#e48175');dot(c,20,4,5,'#fff2db');
    } else if(style==='snow') {
      box(c,-22,-10,44,24,11,'#8db6cf');box(c,-25,6,50,10,5,'#e4f2fa');
      dot(c,0,-11,7,'#fff9eb');
    } else if(style==='night') {
      c.rotate(-0.14);
      box(c,-25,-8,50,25,12,'#7f80b4');
      box(c,-27,9,54,8,4,'#fff2dc');
      dot(c,23,-5,7,'#fff2dc');dot(c,0,2,4,'#ffdb90');
    } else if(style==='bow') {
      c.translate(17,19+Math.sin(t*2));c.rotate(0.3);
      for(const x of [-15,2])box(c,x,-7,13,14,5,'#f58f87');
      dot(c,0,0,5,'#ffe3a0');
    } else if(style==='crown') {
      c.translate(0,-4+Math.sin(t*2)*2);
      c.beginPath(); c.moveTo(-14,7);c.lineTo(-18,-9);c.lineTo(-7,-2);
      c.lineTo(0,-14);c.lineTo(7,-2);c.lineTo(18,-9);c.lineTo(14,7);c.closePath();
      c.fillStyle='#ffd370';c.fill();c.strokeStyle=brown;c.lineWidth=1.5;c.stroke();
      dot(c,0,0,3,'#e48175');
    }
    c.restore();
  };
}());
