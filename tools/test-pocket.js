// Use simulated data only. No access to the desktop, clipboard or personal files.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../lib/pocket'),'utf8');
const handlers={};
const panel={webContents:{send(){}},hide(){},show(){},isDestroyed:()=>false};
let text='already copied', reads=0, captures=0, shown;
const electron={
  clipboard:{readText(){reads++;return text;},writeText(t){text=t;}},
  desktopCapturer:{getSources(){captures++;return [{display_id:'23',thumbnail:{isEmpty:()=>false,toDataURL:()=> 'mock'}}];}},
  ipcMain:{on:(event,fn)=>handlers[event]=fn,handle:(event,fn)=>handlers[event]=fn},
  shell:{showItemInFolder:f=>shown=f},screen:{getAllDisplays:()=>[{},{}]}
};
const mod={};
vm.runInNewContext(source,{module:mod,require:id=>id==='electron'?electron:require(id),setTimeout:f=>f()});
const sender=panel.webContents;
const clear=mod.exports({panels:{pocket:panel},overlay:()=>panel,move:()=>true,command(){},petDisplay:()=>({id:23,size:{width:1200,height:700},scaleFactor:2})});
const run=(key,arg)=>handlers['pocket:action']({sender},key,arg);
(async()=>{
  assert.equal((await run('clips')).length,0);
  assert.equal(reads,0);
  assert.equal(await handlers['pocket:action']({sender:{}},'capture'),undefined);
  assert.equal(captures,0);
  await run('history',true);
  assert.equal((await run('clips')).length,0);
  for(let i=0;i<12;i++){text='item '+i;await run('clips');}
  assert.equal((await run('clips')).length,8);
  await run('copyText',2);assert.equal(text,'item 9');
  clear();assert.equal((await run('clips')).length,0);
  assert.equal(await run('capture'),'mock');
  handlers['pocket:drop']({sender},[__filename,__filename,'invalid']);
  assert.equal((await run('files')).length,1);
  await run('show',0);assert.equal(shown,__filename);
  await run('forget');assert.equal((await run('files')).length,0);
  assert.equal(await run('next'),true);
  console.log('Pocket checks passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
