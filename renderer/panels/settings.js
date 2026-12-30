/* global panel, document */
const $ = (id) => document.getElementById(id);

function show(s) {
  const st = s.settings;
  const sel = $('pet');
  if (sel.options.length !== s.pets.length) sel.innerHTML = s.pets.map((p) => `<option value="${p}">${p}</option>`).join('');
  sel.value = s.pet;
  $('scale').value = Math.round(s.scale * 100); $('scaleV').textContent = `${Math.round(s.scale * 100)}%`;
  $('helpers').value = st.helpers; $('helpersV').textContent = st.helpers;
  $('activity').value = st.activity; $('activityV').textContent = st.activity;
  $('stayPut').checked = !!st.stayPut;
  $('windowJumps').value = st.windowJumps;
  $('sleepWhenAway').checked = !!st.sleepWhenAway;
  $('typeAlong').value = st.typeAlong;
  $('soundOn').checked = !!st.sound.on;
  $('volume').value = Math.round(st.sound.volume * 100); $('volumeV').textContent = `${Math.round(st.sound.volume * 100)}%`;
  for (const k of ['water', 'stretch', 'meals']) $(`r-${k}`).checked = !!st.reminders[k];
  if (document.activeElement !== $('offWork')) $('offWork').value = st.offWork || '';
  $('showInFullscreen').checked = !!st.showInFullscreen;
  $('openAtLogin').checked = !!s.openAtLogin;
}

const set = (k, v) => panel.set(k, v).then(show);
$('pet').onchange = (e) => set('pet', e.target.value);
$('scale').oninput = (e) => { $('scaleV').textContent = `${e.target.value}%`; };
$('scale').onchange = (e) => set('scale', e.target.value / 100);
$('helpers').oninput = (e) => { $('helpersV').textContent = e.target.value; set('helpers', Number(e.target.value)); };
$('activity').oninput = (e) => { $('activityV').textContent = e.target.value; };
$('activity').onchange = (e) => set('activity', Number(e.target.value));
for (const k of ['stayPut', 'sleepWhenAway', 'showInFullscreen', 'openAtLogin']) $(k).onchange = (e) => set(k, e.target.checked);
for (const k of ['windowJumps', 'typeAlong']) $(k).onchange = (e) => set(k, e.target.value);
$('soundOn').onchange = (e) => set('sound.on', e.target.checked);
$('volume').oninput = (e) => { $('volumeV').textContent = `${e.target.value}%`; };
$('volume').onchange = (e) => set('sound.volume', e.target.value / 100);
$('test').onclick = () => panel.testSound();
for (const k of ['water', 'stretch', 'meals']) $(`r-${k}`).onchange = (e) => set(`reminders.${k}`, e.target.checked);
$('offWork').onchange = (e) => set('offWork', e.target.value);
$('offWorkClear').onclick = () => { $('offWork').value = ''; set('offWork', ''); };

panel.get().then(show);
panel.onState(show);
