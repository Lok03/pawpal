// Session-only desktop utilities. The renderer never supplies paths for Finder.
const {clipboard,desktopCapturer,nativeImage,ipcMain,shell,screen}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
module.exports=function install({panels,petDisplay,move,overlay,command}) {
  let files=[],history=false,clips=[],last='';
  const names=()=>files.map(f=>path.basename(f));
  function reset() {history=false;clips=[];last='';}
  ipcMain.on('pocket:drop',(e,paths)=>{
    if(e.sender!==overlay()?.webContents && e.sender!==panels.pocket?.webContents)return;
    if(!Array.isArray(paths))return;
    for(const file of paths.slice(0,12)){
      if(typeof file!=='string'||!path.isAbsolute(file)||!fs.existsSync(file))continue;
      files=[file,...files.filter(f=>f!==file)].slice(0,12);
    }
    panels.pocket?.webContents.send('pocket:files',names());
    command('pocket',files.length);
  });
  ipcMain.handle('pocket:action',async(e,name,arg)=>{
    const panel=panels.pocket;
    if(!panel || e.sender!==panel.webContents)return;
    switch(name){
      case 'next':return move();
      case 'files':return names();
      case 'show':if(Number.isInteger(arg)&&files[arg])shell.showItemInFolder(files[arg]);return;
      case 'forget':files=[];return [];
      case 'history':
        reset();history=arg===true;
        if(history)last=clipboard.readText();
        return;
      case 'clips': {
        if(!history)return [];
        const value=clipboard.readText();
        if(value!==last && value.trim() && value.length<16000){
          clips=[value,...clips.filter(v=>v!==value)].slice(0,8);
        }
        last=value;
        return clips.map(t=>t.slice(0,100));
      }
      case 'copyText':if(history && Number.isInteger(arg)&&clips[arg])clipboard.writeText(clips[arg]);return;
      case 'capture': {
        const display=petDisplay();
        const width=Math.min(2048,Math.round(display.size.width*display.scaleFactor));
        panel.hide();
        try {
          await new Promise(resolve=>setTimeout(resolve,250));
          const shots=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width,height:Math.round(width*display.size.height/display.size.width)}});
          const shot=shots.find(s=>s.display_id===String(display.id)) || (screen.getAllDisplays().length===1?shots[0]:null);
          return shot && !shot.thumbnail.isEmpty()?shot.thumbnail.toDataURL():null;
        } finally { if(!panel.isDestroyed())panel.show(); }
      }
      case 'copyImage': {
        if(typeof arg!=='string'||!arg.startsWith('data:image/png;base64,')||arg.length>32e6)return false;
        const image=nativeImage.createFromDataURL(arg);
        if(image.isEmpty())return false;
        clipboard.writeImage(image);return true;
      }
    }
  });
  return reset;
};
