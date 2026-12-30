const $=id=>document.getElementById(id);
const note=text=>{ $('notice').textContent=text; };
const request=(name,data)=>panel.pocket(name,data);
function show({settings}) {
  $('explore').checked=settings.explore;
  $('weather').value=settings.weather;
}
panel.get().then(show);panel.onState(show);
$('explore').onchange=e=>panel.set('explore',e.target.checked);
$('weather').onchange=e=>panel.set('weather',e.target.value);
$('next').onclick=async()=>{$('next').textContent=await request('next')?'Moved':'Only one display';};
function rows(id,items,label,action) {
  $(id).replaceChildren();
  items.forEach((item,index)=>{
    const row=document.createElement('div');row.className='row';
    const text=document.createElement('span');text.className='grow';text.textContent=item;
    const button=document.createElement('button');button.textContent=label;
    button.onclick=()=>action(index);row.append(text,button);$(id).append(row);
  });
}
function renderFiles(items){rows('files',items,'Show in Finder',i=>request('show',i));}
panel.onFiles(renderFiles);
request('files').then(renderFiles);
$('forget').onclick=()=>request('forget').then(renderFiles);
for(const event of ['dragover','dragleave','drop']) document.addEventListener(event,e=>{
  e.preventDefault();$('drop').classList.toggle('active',event==='dragover');
});
let timer;
$('history').onchange=async e=>{
  clearInterval(timer);
  const on=e.target.checked;
  $('clips').replaceChildren();
  await request('history',on);
  if(on && $('history').checked) timer=setInterval(async()=>{
    const items=await request('clips');
    if($('history').checked) rows('clips',items,'Copy',i=>request('copyText',i));
  },900);
};
const canvas=$('sketch'), c=canvas.getContext('2d');
let original=null,strokes=[],drawing=false;
function redraw(){
  if(!original)return;
  c.drawImage(original,0,0);
  for(const {color,points} of strokes){
    c.lineCap=c.lineJoin='round'; c.strokeStyle=color;c.lineWidth=canvas.width/230;
    c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.stroke();
  }
}
function point(e){
  const b=canvas.getBoundingClientRect();
  strokes.at(-1).points.push([(e.clientX-b.left)*canvas.width/b.width,(e.clientY-b.top)*canvas.height/b.height]);
  redraw();
}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drawing=true;strokes.push({color:$('ink').value,points:[]});point(e);};
canvas.onpointermove=e=>{if(drawing)point(e);};
canvas.onlostpointercapture=()=>{drawing=false;};
$('capture').onclick=async()=>{
  try {
    const url=await request('capture');
    if(!url) throw Error();
    const img=new Image();img.src=url;await img.decode();
    original=img;strokes=[];canvas.width=img.width;canvas.height=img.height;canvas.hidden=false;
    redraw();note('Draw on the image below.');
  }catch{note('Capture unavailable. Check macOS Screen Recording access.');}
};
$('reset').onclick=()=>{strokes.pop();redraw();};
$('clear').onclick=()=>{original=null;strokes=[];canvas.width=0;canvas.hidden=true;note('Cleared.');};
$('copy').onclick=async()=>{if(original && await request('copyImage',canvas.toDataURL()))note('Copied to clipboard.');};
