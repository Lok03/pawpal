/* global panel */
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');
const key = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const today = () => key(new Date());
const date = day => new Date(day+'T12:00');
const stamp = entry => new Date(entry.day+'T'+entry.time).getTime();
const label = day => date(day).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
let items = [], selected = today(), timeline = false, editing;
function el(tag,text,cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function choose(day) {
  selected = day;
  timeline = false;
  render();
}
function month(step) {
  const d = date(selected);
  d.setDate(1);
  d.setMonth(d.getMonth()+step);
  choose(key(d));
}
function drawGrid() {
  const start = date(selected);
  const m = start.getMonth();
  $('month').textContent = start.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  start.setDate(1);
  start.setDate(1-(start.getDay()+6)%7);
  const grid = $('grid');
  grid.replaceChildren();
  for (const day of ['Mo','Tu','We','Th','Fr','Sa','Su']) grid.append(el('span',day));
  const marks = new Map();
  for (const item of items) {
    if (!marks.has(item.day)) marks.set(item.day,new Set());
    marks.get(item.day).add(item.done?'done':item.time?'scheduled':'note');
  }
  for (let j=0;j<42;j++) {
    const day = key(start);
    const b = el('button',String(start.getDate()),start.getMonth()===m?'':'outside');
    if (day===today()) b.classList.add('today');
    b.setAttribute('aria-pressed',day===selected);
    const dots = el('i');
    for (const kind of marks.get(day)||[]) dots.append(el('b','',kind));
    b.setAttribute('aria-label',[label(day),...(marks.get(day)||[])].join(' '));
    b.append(dots);
    b.onclick = () => choose(day);
    grid.append(b);
    start.setDate(start.getDate()+1);
  }
}
function row(item) {
  const container = el('div','','entry');
  const check = el('input');
  check.type = 'checkbox';
  check.checked = item.done;
  check.setAttribute('aria-label','Completed '+item.title);
  check.onchange = async () => {
    if (!await change('toggle',{id:item.id})) check.checked = item.done;
  };
  const edit = el('button');
  const late = !item.done && item.time && stamp(item)<Date.now();
  const reminder = item.lead===1440?'1 day':item.lead===60?'1 hr':item.lead+' min';
  const info = [item.time || 'Note'];
  if (item.done) info.push('Done');
  else if (late) info.push('Overdue');
  else if (item.time && item.lead) info.push(reminder+' early');
  edit.append(el('small',info.join('  ·  '),late?'late':''),el('strong',item.title));
  if (item.notes) edit.append(el('p',item.notes));
  edit.title = 'Edit entry';
  edit.onclick = () => openEditor(item);
  container.append(check,edit);
  return container;
}
function drawAgenda() {
  $('day').setAttribute('aria-pressed',!timeline);
  $('timeline').setAttribute('aria-pressed',timeline);
  $('heading').textContent = timeline?'Open tasks & upcoming notes':label(selected);
  const list = $('entries');
  list.replaceChildren();
  const entries = items.filter(i => timeline ? !i.done && (i.time || i.day>=today()) : i.day===selected);
  let prev;
  for (const item of entries) {
    if (timeline && item.day!==prev) list.append(el('h3',label(item.day)));
    prev = item.day;
    list.append(row(item));
  }
  if (!entries.length) list.append(el('div',timeline?'You’re all caught up.':'Nothing planned. Add a note or a timed task.','empty'));
  const next = items.find(i => !i.done && i.time && stamp(i)>Date.now());
  $('soon').textContent = next ? 'Up next · '+next.time : 'A little reminder';
  $('detail').textContent = next ? next.title+' · '+label(next.day) : 'Pick a date and add a time so I can remind you.';
}
function render() { drawGrid(); drawAgenda(); }
function help() {
  $('lead').disabled = !$('time').value;
  $('help').textContent = !$('time').value ? 'Leave the time blank to save a note without alerts.'
    : $('lead').value==='0' ? 'I’ll remind you when it’s due.' : 'I’ll remind you early and again when it’s due.';
}
function openEditor(item) {
  editing = item?.id;
  $('caption').textContent = item?'Edit entry':'New entry';
  $('title').value = item?.title || '';
  $('date').value = item?.day || selected;
  $('time').value = item?.time || '';
  $('lead').value = item?.time ? item.lead : 15;
  $('notes').value = item?.notes || '';
  $('error').textContent = '';
  $('remove').hidden = !item;
  $('remove').textContent = 'Delete';
  help();
  $('editor').showModal();
}
async function change(action,input) {
  const error = $('editor').open ? $('error') : $('message');
  error.textContent = '';
  try {
    const result = await panel.calendar(action,input);
    if (!result.error) return true;
    error.textContent = result.error;
  } catch { error.textContent = 'Could not save. Please try again.'; }
  return false;
}
$('form').onsubmit = async e => {
  e.preventDefault();
  const input = {id:editing,title:$('title').value,day:$('date').value,time:$('time').value,
    lead:Number($('lead').value),notes:$('notes').value};
  $('save').disabled = true;
  if (await change('save',input)) { $('editor').close(); choose(input.day); }
  $('save').disabled = false;
};
$('remove').onclick = async () => {
  if ($('remove').textContent==='Delete') { $('remove').textContent='Confirm delete'; return; }
  if (await change('remove',{id:editing})) $('editor').close();
};
$('cancel').onclick = () => $('editor').close();
$('add').onclick = () => openEditor();
$('time').oninput = $('lead').onchange = help;
$('today').onclick = () => choose(today());
$('prev').onclick = () => month(-1);
$('next').onclick = () => month(1);
$('timeline').onclick = () => { timeline = true; drawAgenda(); };
$('day').onclick = () => choose(selected);
function update(state) { items = state.calendar; render(); }
panel.onState(update);
panel.get().then(update);
let minute = Math.floor(Date.now()/60000);
setInterval(() => {
  const now = Math.floor(Date.now()/60000);
  if (minute!==now) { minute=now; render(); }
},1000);
