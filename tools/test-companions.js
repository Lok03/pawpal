// Exercise the real renderer with a simulated clock and a recording canvas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
async function test(name) {
  const def = require('../pets/'+name+'/pet.json');
  const settings = { typeAlong:'active', activity:0, helpers:6, quiet:false, stayPut:false, reminders:{}, sound:{} };
  const screen = { top:0, left:0, right:1280, floor:760 };
  const info = {pet:{name,def,baseUrl:path.join(root,'pets',name)+'/'},settings,scale:1,screen,forms:[]};
  let windows,clouds,now=0, frame, taps, configure, depth=0, bites=0, draws=0, seed=47;
  const timers=[], sounds=[];
  const noop=()=>{};
  const context=new Proxy({
    save(){depth++;},restore(){assert.ok(--depth>=0);},
    createRadialGradient:()=>({addColorStop:noop}),
    getImageData:()=>({data:[0,0,0,255]}),
    measureText:()=>({width:28}),
  }, {get(obj,key){
    return obj[key] ?? ((...args)=>{
      for(const n of args) if(typeof n==='number') assert.ok(Number.isFinite(n),String(key));
      if(key==='drawImage')draws++;
    });
  }});
  const el={getContext:()=>context,style:{},addEventListener:noop,classList:{add:noop,remove:noop,toggle:noop}};
  const desk=new Proxy({onWindows:f=>windows=f,onClouds:f=>clouds=f,getInfo:async()=>info,getWindows:async()=>[],onTap:f=>taps=f,onSettings:f=>configure=f},{get:(o,k)=>o[k]||noop});
  const env={desk,innerWidth:1280,innerHeight:780,addEventListener:noop,Math:Object.create(Math),
    Image:class {set src(file) {
      const png=fs.readFileSync(file);this.width=png.readUInt32BE(16);this.height=png.readUInt32BE(20);this.onload?.();
    }},
    document:{body:el,createElement:()=>el,getElementById:()=>el,addEventListener:noop},
    drawFace:()=>false,Radial:{isOpen:()=>false},Sound:{configure:noop,play(n){sounds.push(n);if(n==='eat')bites++;}},
    performance:{now:()=>now},requestAnimationFrame:f=>frame=f,setInterval:noop,clearTimeout:noop,
    setTimeout:(fn,delay)=>timers.push({fn,at:now+delay}),
    console:{error:e=>{throw e;},warn:e=>{throw Error(e);}}};
  env.Math.random=()=>((seed=seed*16807%2147483647)/2147483647);
  env.window=env;
  vm.createContext(env);
  for(const file of ['props','rig','kitchen','actions','home','family','helpers','looks','engine']){
    vm.runInContext(fs.readFileSync(path.join(root,'renderer',file+'.js'),'utf8'),env,{filename:file+'.js'});
  }
  await new Promise(resolve=>setImmediate(resolve));
  const debug=env.__deskdebug, api=debug.helperApi;
  function advance(ms) {
    for(let i=0;i<ms;i+=25){
      now+=25;
      for(const timer of timers) if(timer.fn && timer.at<=now){timer.fn();timer.fn=null;}
      frame(now);assert.equal(depth,0);
    }
  }
  advance(200);assert.ok(draws>0);
  taps();advance(125);assert.equal(debug.state().state,'type');
  advance(1700);assert.equal(debug.state().state,'idle');
  configure({scale:1,settings:{...settings,quiet:true}});
  taps();advance(6500);assert.equal(debug.state().state,'idle');
  assert.equal(new Set(api.list().map(h=>h.trait)).size,6);
  configure({scale:1,settings});
  debug.run('home');advance(100);
  for(const key of ['pairs','hug','hide','play','dance','ride','parade']){
    debug.run('group',key);advance(1100);assert.equal(api.family.mode,key);
  }
  advance(5000);
  debug.run('eat');advance(2000);
  assert.equal(debug.state().meal,'eating','plate delivered before the fallback timeout');
  advance(11000);assert.equal(bites,5);assert.equal(debug.state().meal,null);
  assert.ok(!api.list().some(h=>h.carry));
  debug.run('ball');advance(800);assert.ok(debug.state().ball);
  debug.run('unball');advance(800);assert.ok(!debug.state().ball);
  debug.run('sing');advance(5800);assert.equal(debug.state().state,'idle');
  debug.run('read');advance(11750);assert.equal(debug.state().state,'read');
  advance(400);assert.equal(debug.state().state,'idle');
  debug.run('read');advance(500);taps();advance(100);assert.equal(debug.state().state,'type');
  debug.run('sleep');advance(3200);assert.equal(debug.state().state,'sleep');
  taps();advance(24000);assert.equal(debug.state().state,'sleep');
  assert.ok(sounds.includes('snore'));
  debug.run('wake');advance(700);
  for(const outfit of ['night','bow','crown']){
    configure({scale:1,settings:{...settings,outfit}});advance(250);
  }
  debug.run('home');
  const [a,b]=api.list();
  Object.assign(a,{state:'idle',on:null,x:180,y:760});
  Object.assign(b,{state:'idle',on:null,x:180,y:760});
  api.grab(a);assert.equal(api.release(a,0,0),'merged');
  assert.equal(api.count(),6);assert.ok(api.burst(b));assert.equal(api.count(),6);
  configure({scale:1,settings:{...settings,helpers:0}});
  advance(2400);assert.equal(api.list().length,0);
  debug.run('eat');advance(9000);assert.equal(bites,10);
  clouds([{kind:'focus',duration:60000,until:Date.now()+40000,text:'Focus'}]);
  for(const [kind,[,,,speed]] of Object.entries(env.Kitchen.meals)){
    const before=bites;
    debug.run('eat',kind);advance(10500);
    assert.equal(bites-before,env.Kitchen.meals[kind][2],kind);
    assert.equal(debug.state().meal,null);
  }
  for(const action of ['clean','fish','plane']){
    debug.run(action);advance(4250);
    assert.equal(debug.state().state,'idle');
  }
  for(let i=0;i<19;i++){taps();advance(200);}
  advance(1500);assert.equal(debug.state().state,'stretch');
  advance(1400);
  windows([{id:17,x:0,y:600,segs:[[0,1280]]}]);
  debug.run('climb');advance(2250);assert.equal(debug.state().y,600);
  debug.run('windowPeek');advance(500);assert.equal(debug.state().state,'windowPeek');
  advance(3200);windows([]);advance(1600);
  assert.equal(debug.state().y,screen.floor);
  configure({scale:1,settings:{...settings,quiet:true}});advance(9000);configure({scale:1,settings});
  for(const name of ['tower','pile','slide','football']){
    debug.run('group',name);advance(3600);
    assert.equal(api.family.mode,name);
    assert.ok(api.list().every(h=>Number.isFinite(h.x+h.y)));
    if(name==='tower')assert.ok(api.list().some(h=>h.state==='stacked'));
    if(name==='pile')assert.ok(api.list().some(h=>h.state==='nap'));
    if(name==='football')assert.ok(api.list()[0].curl>0);
  }
  const still = {...settings,activity:100,helpers:0,stayPut:true};
  configure({scale:1,settings:{...still,quiet:true}});
  advance(30000);assert.equal(debug.state().state,'idle');
  configure({scale:1,settings:still});
  const seen = new Set();
  for(let i=0;i<600;i++) {
    advance(250);
    const {state,dancing}=debug.state();
    if (dancing) seen.add('dance');
    if (['read','sing','sleep','stretch'].includes(state)) seen.add(state);
    if (seen.size===5) break;
  }
  assert.deepEqual([...seen].sort(),['dance','read','sing','sleep','stretch']);
  for (let i=0;i<700 && debug.state().state!=='sleep';i++) advance(250);
  assert.equal(debug.state().state,'sleep');
  taps();advance(125);assert.equal(debug.state().state,'type');
  const home=env.createHome(screen,640,1);
  assert.equal(home.spots.map(x=>home.hit(x,745)).join(','),'sleep,dance,eat,type,play,hug');
  console.log(name,'passed',draws,'draw calls');
}
(async()=>{for(const name of ['girl','bunny-girl'])await test(name);})().catch(e=>{console.error(e);process.exitCode=1;});
