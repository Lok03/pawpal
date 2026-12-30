/* global panel, document */
const $ = (id) => document.getElementById(id);
let state = null;
$('calendar').onclick = () => panel.openCalendar();

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  kids.forEach((k) => e.append(k));
  return e;
}
function when(at) {
  const d = new Date(at); const now = new Date();
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return hm;
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `Tmrw ${hm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}
function left(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function render() {
  const n = state.notes;
  // alarms
  const al = $('alarms'); al.innerHTML = '';
  if (!n.alarms.length) al.append(el('div', { className: 'empty', textContent: 'No alarms' }));
  for (const a of n.alarms) {
    const rm = el('button', { className: 'icon', textContent: '✕', title: 'Remove' });
    rm.onclick = () => panel.removeAlarm(a.id);
    al.append(el('div', { className: 'row' },
      el('span', { className: 'when', textContent: `${a.daily ? '🔁 ' : ''}${when(a.at)}`, title: a.daily ? 'Every day' : '' }),
      el('span', { className: 'grow', textContent: a.text }),
      el('span', { className: 'hint', textContent: `in ${left(a.at - Date.now())}` }),
      rm));
  }
  $('alarmCount').textContent = `${n.alarms.length}/${state.maxAlarms}`;
  // to-dos
  const td = $('todos'); td.innerHTML = '';
  if (!n.todos.length) td.append(el('div', { className: 'empty', textContent: 'Nothing to do. Nice!' }));
  for (const t of n.todos) {
    const box = el('input', { type: 'checkbox', checked: t.done });
    box.onchange = () => panel.toggleTodo(t.id, 'done');
    const pin = el('button', { className: `icon pin${t.pinned ? ' on' : ''}`, textContent: '📌', title: t.pinned ? 'Unpin from her head' : 'Pin above her head', disabled: t.done });
    pin.onclick = () => panel.toggleTodo(t.id, 'pinned');
    const rm = el('button', { className: 'icon', textContent: '✕', title: 'Remove' });
    rm.onclick = () => panel.removeTodo(t.id);
    td.append(el('div', { className: `row${t.done ? ' done' : ''}` }, box, el('span', { className: 'grow', textContent: t.text }), pin, rm));
  }
  $('todoCount').textContent = `${n.todos.filter((t) => !t.done).length}/${state.maxTodos}`;
  // focus
  $('focusIdle').hidden = !!n.focus; $('focusRun').hidden = !n.focus;
  if (n.focus) { $('focusLeft').textContent = left(n.focus.until - Date.now()); $('focusWhat').textContent = n.focus.label || 'Focus'; }
}

async function addAlarm() {
  const r = await panel.addAlarm($('alarmText').value);
  $('alarmErr').textContent = r.error || '';
  if (!r.error) $('alarmText').value = '';
}
$('alarmAdd').onclick = addAlarm;
$('alarmText').onkeydown = (e) => { if (e.key === 'Enter') addAlarm(); };
document.querySelectorAll('#presets button').forEach((b) => {
  b.onclick = async () => {
    const r = await panel.addAlarmIn(Number(b.dataset.m), $('alarmText').value.trim() || `${b.dataset.m} minutes are up!`);
    $('alarmErr').textContent = r.error || '';
    if (!r.error) $('alarmText').value = '';
  };
});
async function addTodo() {
  const r = await panel.addTodo($('todoText').value);
  $('todoErr').textContent = r.error || '';
  if (!r.error) $('todoText').value = '';
}
$('todoAdd').onclick = addTodo;
$('todoText').onkeydown = (e) => { if (e.key === 'Enter') addTodo(); };
document.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => panel.focus(Number(b.dataset.f), $('focusLabel').value.trim()); });
$('focusStop').onclick = () => panel.focus(0);

panel.get().then((s) => { state = s; render(); });
panel.onState((s) => { state = s; render(); });
setInterval(() => { if (state) render(); }, 1000);
