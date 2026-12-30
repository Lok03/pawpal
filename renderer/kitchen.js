// All food motion uses the same clock as the bite sounds and hand poses.
(function () {
  const meals = {
    carrot: ['Carrot','🥕',5,0.9], ramen:['Ramen','🍜',4,1.22], burger:['Burger','🍔',4,1.12],
    tea:['Bubble tea','🧋',5,0.82], cake:['Cake','🍰',4,1.04],
    melon:['Watermelon','🍉',5,0.98], cookie:['Cookie','🍪',5,0.78],
  };
  function prepare(kind, favourite) {
    if (!Object.hasOwn(meals,kind)) kind='carrot';
    const [name,icon,count,interval]=meals[kind];
    const speed=interval*(kind===favourite?0.91:1);
    return {kind,name,icon,count,speed,duration:1.0+count*speed,favourite:kind===favourite};
  }
  const clamp=x=>Math.min(1,Math.max(0,x));
  function pose(m) {
    const cycle=Math.max(0,(m.t-0.4)/m.speed);
    const phase=cycle%1, bite=Math.floor(cycle);
    const smooth=x=>clamp(x)**2*(3-2*clamp(x));
    const lift=bite<m.count?smooth(phase/0.54)*(1-smooth((phase-0.56)/0.4)):0;
    const chew=bite<m.count && phase>0.54 ? Math.sin((phase-0.54)*21)**2:0;
    return {lift,chew,phase,bite};
  }
  function serve(c,m,lap,mouth,hand) {
    const {lift,phase,bite}=pose(m);
    const start=clamp(m.t/0.4), end=clamp(1-(m.duration-m.t)/0.6);
    const carry=start-end, left=1-m.bites/m.count;
    const x=m.offset*(1-carry), y=lap*carry-(m.handoff||0)*(1-start)-8*Math.sin(Math.PI*carry);
    const ink='#743e2e';
    function oval(x,y,w,h,color,edge=false){
      if(w<=0||h<=0)return;
      c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill();
      if(edge){c.lineWidth=1;c.strokeStyle=ink;c.stroke();}
    }
    function line(x,y,a,b,color,width=1.4){
      c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.stroke();
    }
    function poly(points,color){
      c.beginPath();points.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));
      c.closePath();c.fillStyle=color;c.fill();c.lineWidth=1;c.strokeStyle=ink;c.stroke();
    }
    Props.plate(c,x,y,0.7+0.3*start,false);
    const fx=x*(1-lift)+2*lift;
    const contact={tea:10,carrot:2,burger:6,melon:0,cookie:6,ramen:0,cake:0}[m.kind];
    const fy=(y-7)*(1-lift)+(mouth+contact)*lift;
    if (carry<1) {
      const drawHand=hand;
      hand=(side,hx,hy)=>drawHand(side,side*16+(hx-side*16)*carry,lap+(hy-lap)*carry);
    }
    const grip=(width,dy=4)=>{ for(const side of [-1,1])hand(side,fx+side*width,fy+dy); };
    if(!left && !lift && m.kind!=='tea' && m.kind!=='melon'){
      hand(-1,-19,lap);hand(1,19,lap);return;
    }
    switch(m.kind){
      case 'carrot': {
        const length=6+left*23;
        c.save();c.translate(fx,fy);c.rotate(-0.7);
        poly([[0,-3],[6,length],[0,length+3],[-6,length]],'#ff9038');
        for(let i=-1;i<=1;i++)line(0,length+2,i*6,length+8,'#72a962',3);
        for(let i=8;i<length;i+=6)line(-3,i,0,i,'#ca5928');
        c.restore();hand(-1,fx-5,fy+11);hand(1,fx+14,fy+12);break;
      }
      case 'ramen': {
        poly([[x-19,y-14],[x+19,y-14],[x+10,y],[x-10,y]],'#d96951');
        oval(x,y-14,19,5,'#fff6e5',true);oval(x,y-14,16*left,3*left,'#f5b43a');
        hand(-1,-21,lap-5);
        const tip=(y-14)*(1-lift)+mouth*lift;
        if (phase<0.55 && lift>0) for(let i=0;i<3;i++){
          c.beginPath();c.moveTo(fx+i*2,tip);c.quadraticCurveTo(fx-6+i*5,tip+10,x+i*3,y-12);
          c.strokeStyle='#ffc951';c.lineWidth=1.6;c.stroke();
        }
        for(let j of [0,3])line(fx,tip,fx+25,tip-5-j,ink,1.6);
        hand(1,fx+21,tip-3);break;
      }
      case 'burger': {
        const w=7+left*12, squash=1-0.28*lift;
        for(const [dy,color,h] of [[6,'#efa353',4],[2,'#783f28',4],[-1,'#79ac4d',3],[-5,'#ffbc66',6]])
          oval(fx,fy+dy*squash,w,h*squash,color,true);
        for(let i=-1;i<=1;i++)oval(fx+i*4,fy-7*squash,1,0.6,'#fff3c6');
        grip(w-1);break;
      }
      case 'tea': {
        const top=fy+3;
        line(fx,top+8,fx+4,top-13,'#733e3f',2);
        poly([[fx-10,top],[fx+10,top],[fx+7,top+21],[fx-7,top+21]],'#fff0da');
        c.fillStyle='#d99a69';c.fillRect(fx-7,top+20-18*left,14,18*left);
        for(let i=0;i<Math.ceil(left*5);i++)oval(fx-5+i*2.5,top+18-i%2*3,1.6,1.6,ink);
        oval(fx,top,11,3,'#ffe5ce',true);grip(11,14);break;
      }
      case 'cake': {
        const w=left*31;
        if(w>0){c.fillStyle='#eb9c79';c.fillRect(x-w/2,y-17,w,15);c.fillStyle='#fff5e1';c.fillRect(x-w/2,y-17,w,4);c.fillRect(x-w/2,y-9,w,2);}
        line(fx,fy,fx+18,fy+7,'#84919b',2);
        for(let i=0;i<3;i++)line(fx+4,fy+i,fx-2,fy+i-2,'#84919b',1);
        if(phase<0.54 && lift>0)oval(fx,fy,5,4,'#ffe3cc',true);
        if(m.bites)oval(10,mouth+2,3.5,2.3,'#fffbec');
        hand(-1,-22,lap);hand(1,fx+18,fy+7);break;
      }
      case 'melon': {
        for(const [r,color] of [[19,'#569252'],[16,'#e6edab'],[14*left,'#fa7465']]){
          c.beginPath();c.arc(fx,fy,r,0,Math.PI);c.fillStyle=color;c.fill();
        }
        if(left>0.5) for(let i=-1;i<=1;i++)oval(fx+6*i,fy+4,0.8,1.5,ink);
        grip(16,9);break;
      }
      case 'cookie': {
        const r=5+left*10;oval(fx,fy,r,r,'#e4a157',true);
        for(let i=0;i<6;i++)oval(fx+Math.sin(i*2.4)*r*0.64,fy+Math.cos(i*2.4)*r*0.62,1.6,1.6,ink);
        grip(r,6);break;
      }
    }
  }
  window.Kitchen={meals,prepare,pose,serve};
}());
