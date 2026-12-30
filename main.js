// Desk Pet: main process.
// One transparent, always-on-top window covers the primary screen. Mouse clicks
// pass through it everywhere except on the pet itself (the page decides that
// pixel by pixel and tells us via 'pet:capture').
const {
  app, BrowserWindow, Tray, Menu, screen, globalShortcut, ipcMain, nativeImage, shell, powerMonitor, clipboard,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { parseTime } = require('./lib/parse-time');
const calendar = require('./lib/calendar');
const finder = require('./lib/finder');

const PETS_DIR = path.join(__dirname, 'pets');
const STATE_FILE = path.join(app.getPath('userData'), 'state.json');
const HIDE_SHORTCUT = 'CommandOrControl+Alt+P';
const FIND_SHORTCUT = 'CommandOrControl+Alt+F';
const MAX_ALARMS = 6;
const MAX_TODOS = 3;

const DEFAULT_SETTINGS = {
  stayPut: false,           // no wandering, no jumping onto windows by itself
  windowJumps: 'sometimes', // off | rarely | sometimes | often
  sleepWhenAway: true,      // nap when you leave the computer
  reminders: { water: false, stretch: false, meals: false },
  helpers: 3,               // little helpers out at once (0-12)
  activity: 50,             // 0 = calm, 100 = always up to something
  sound: { on: false, volume: 0.5 },
  weather:'none', explore:false, outfit: 'auto', dance: false, bond: 0,
  typeAlong: process.platform === 'darwin' ? 'active' : 'off',         // off | active (while you type) | always
  showInFullscreen: false,  // stay visible over full-screen apps and videos
  quiet: false,             // no sounds, nothing by itself; ends when the app restarts
  bedtime: '',              // "23:00": says good night, then no water/stretch reminders until 5:00
  offWork: '',              // "18:00": countdown cloud in the last hour of the day
};

let state = { pet: 'mochi', x: null, scale: 1, settings: {}, notes: {} };
try { Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); } catch {}
state.settings = {
  ...DEFAULT_SETTINGS,
  ...state.settings,
  reminders: { ...DEFAULT_SETTINGS.reminders, ...(state.settings || {}).reminders },
  sound: { ...DEFAULT_SETTINGS.sound, ...(state.settings || {}).sound },
};
// Enable the requested typing link once for upgrades from the old idle-time detector.
if (process.platform === 'darwin' && !state.settings.rhythmVersion) {
  state.settings.rhythmVersion = 1;
  if (state.settings.typeAlong === 'off') state.settings.typeAlong = 'active';
}
state.settings.quiet = false;
state.calendar ??= [];
state.notes = { alarms: [], todos: [], focus: null, ...state.notes };
function saveState() {
  state.lastVisit=Date.now();
  try {
    fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(state, null, 2), {mode:0o600});
    fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
    return true;
  } catch { return false; }
}

let win = null;
let tray = null;
let lastWindows = [];
let userHidden = false;       // hidden from the menu / shortcut
let fullscreenHidden = false; // hidden because a full-screen app is in front
const panels = {};            // settings / notes / finder windows

/* ---------- pets ---------- */
function listPets() {
  return fs.readdirSync(PETS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(PETS_DIR, d.name, 'pet.json')))
    .map((d) => d.name);
}

function loadPet(name) {
  const dir = path.join(PETS_DIR, name);
  const def = JSON.parse(fs.readFileSync(path.join(dir, 'pet.json'), 'utf8'));
  return { name, def, baseUrl: pathToFileURL(dir + path.sep).href };
}

// The forms a pet switches between with a double-click: the "forms" list in its
// pet.json (other pet folder names), always including itself.
function formsOf(pet) {
  const all = listPets();
  const forms = (pet.def.forms || []).filter((f) => all.includes(f));
  if (forms.length && !forms.includes(pet.name)) forms.unshift(pet.name);
  return forms;
}

/* ---------- screen ---------- */
// The monitor she's on. Back to the main one if hers is unplugged.
function petDisplay() {
  return screen.getAllDisplays().find((d) => d.id === state.display) || screen.getPrimaryDisplay();
}
function screenInfo() {
  const d = petDisplay();
  const b = d.bounds;
  const wa = d.workArea; // excludes the menu bar / Dock / taskbar
  return {
    id: d.id,
    bounds: b,
    // all in window (CSS px) coordinates
    floor: wa.y + wa.height - b.y,
    left: wa.x - b.x,
    right: wa.x + wa.width - b.x,
    top: wa.y - b.y,
  };
}

function artOf(name) {
  try { const p = loadPet(name); return p.def.image ? p.baseUrl + p.def.image : null; } catch { return null; }
}

function petInfo() {
  const pets = listPets();
  if (!pets.includes(state.pet)) state.pet = pets[0];
  let pet;
  try { pet = loadPet(state.pet); } catch (e) {
    console.error(`Could not load pet "${state.pet}":`, e.message);
    pet = loadPet('mochi');
  }
  const forms = formsOf(pet);
  return {
    pet, forms, formArt: Object.fromEntries(forms.map((f) => [f, artOf(f)])), screen: screenInfo(), savedX: state.x, scale: state.scale, settings: state.settings,
  };
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}
function sendInfo() { send('pet:info', petInfo()); }
function sendSettings() { syncRhythm(); send('pet:settings', { settings: state.settings, scale: state.scale }); sendPanels(); }
function command(name, arg) { send('pet:command', name, arg); }

/* ---------- other apps' windows (so the pet can sit on them) ---------- */
function subtract(segs, [a, b]) {
  const out = [];
  for (const [s, e] of segs) {
    if (b <= s || a >= e) { out.push([s, e]); continue; }
    if (a > s) out.push([s, a]);
    if (b < e) out.push([b, e]);
  }
  return out;
}

// From front-to-back window rectangles (screen coords), work out which parts of
// each window's top edge can be seen, i.e. where the pet could sit.
function perches(wins) {
  const d = petDisplay();
  const b = d.bounds; const wa = d.workArea;
  const res = [];
  wins.forEach((w, i) => {
    const { y } = w;
    if (y <= wa.y + 4) return;                 // maximised or touching the menu bar
    if (y > wa.y + wa.height - 80) return;     // too close to the floor to matter
    if (y < b.y || y > b.y + b.height) return; // on another display
    let segs = [[Math.max(w.x, b.x), Math.min(w.x + w.w, b.x + b.width)]];
    for (let j = 0; j < i; j++) {
      const o = wins[j];
      if (y >= o.y - 2 && y <= o.y + o.h) segs = subtract(segs, [o.x, o.x + o.w]);
    }
    segs = segs.filter(([s, e]) => e - s >= 70);
    if (segs.length) res.push({ id: w.id, x: w.x - b.x, y: y - b.y, segs: segs.map(([s, e]) => [s - b.x, e - b.x]) });
  });
  return res;
}

// a window exactly covering the screen (a full-screen app, video or game) hides the pet
function checkFullscreen() {
  const b = petDisplay().bounds;
  const full = !state.settings.showInFullscreen
    && lastWindows.some((w) => w.x === b.x && w.y === b.y && w.w === b.width && w.h === b.height);
  if (full === fullscreenHidden || !win) return;
  fullscreenHidden = full;
  if (full) win.hide(); else if (!userHidden) win.showInactive();
}

// Start sampling only when the user has selected a typing mode.
let rhythm = null;
let playback = null;
function syncRhythm() {
  const watchAudio = process.platform === 'darwin' && !state.settings.quiet && state.settings.dance;
  if (!watchAudio && playback) { playback.kill(); playback = null; }
  if (watchAudio && !playback) {
    const child = spawn(path.join(__dirname, 'bin', 'windows-helper'),
      [String(process.pid), '--output'], { stdio: ['ignore', 'pipe', 'ignore'] });
    playback = child;
    require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
      if (child === playback && line === 'playing') command('music', true);
    });
    child.on('error', e => console.warn('Playback check unavailable', e.message));
    child.on('close', () => { if (playback === child) playback = null; });
  }
  const enabled = process.platform === 'darwin' && !state.settings.quiet
    && ['active', 'always'].includes(state.settings.typeAlong);
  if (!enabled) {
    if (rhythm) rhythm.kill();
    rhythm = null;
    return;
  }
  if (rhythm) return;
  const child = spawn(path.join(__dirname, 'bin', 'windows-helper'),
    [String(process.pid), '--rhythm'], { stdio: ['ignore', 'pipe', 'ignore'] });
  rhythm = child;
  require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
    if (child === rhythm && line === 'tap' && win?.isVisible()) send('pet:tap');
  });
  child.on('error', e => console.warn('Typing unavailable', e.message));
  child.on('close', () => { if (rhythm === child) rhythm = null; });
}

function startWindowHelper() {
  const bin = path.join(__dirname, 'bin', 'windows-helper');
  if (process.platform !== 'darwin' || !fs.existsSync(bin)) return;
  const child = spawn(bin, [String(process.pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = '';
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
      try { lastWindows = JSON.parse(line); send('pet:windows', perches(lastWindows)); checkFullscreen(); } catch {}
    }
  });
  child.on('error', (e) => console.error('window helper:', e.message));
  app.on('will-quit', () => child.kill());
}

/* ---------- the overlay window ---------- */
function refit() {
  if (!win) return;
  win.setBounds(screenInfo().bounds);
  sendInfo();
  send('pet:windows', perches(lastWindows));
}

function createWindow() {
  const { bounds } = screenInfo();
  win = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    enableLargerThanScreen: true, // or macOS pushes it below the menu bar and the floor ends up off screen
    acceptFirstMouse: true, // the first click on the pet counts
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}), // clicking it doesn't steal focus
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-start-loading', () => { petReady = false; });
  win.once('ready-to-show', () => win.showInactive());
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') console.log(`[page] ${e.message}`);
  });
  if (process.env.DESKPET_SNAPSHOT) selfTest(process.env.DESKPET_SNAPSHOT);

  screen.on('display-metrics-changed', refit);
  screen.on('display-added', refit);
  screen.on('display-removed', refit);
}

// Developer check: DESKPET_SNAPSHOT=<folder> npm start
// Cycles through every pet, saves a picture of each around the pet, then quits.
// DESKPET_TEST=<js> runs extra page code instead (see tools/).
function selfTest(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  win.setIgnoreMouseEvents(true); // your real mouse would disturb the pretend clicks
  win.setIgnoreMouseEvents = () => {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (file) => {
    const pos = await win.webContents.executeJavaScript('({x: window.__deskpet.x, y: window.__deskpet.y})');
    const img = await win.webContents.capturePage({
      x: Math.max(0, Math.round(pos.x) - 200), y: Math.max(0, Math.round(pos.y) - 260), width: 400, height: 290,
    });
    fs.writeFileSync(path.join(outDir, file), img.toPNG());
  };
  win.webContents.once('did-finish-load', async () => {
    await wait(1500);
    if (process.env.DESKPET_TEST) {
      const steps = require(path.resolve(process.env.DESKPET_TEST));
      await steps({ win, wait, shot, command, switchPet, state, buildPetMenu, openPanel, panels, ipcMain, parseTime });
    } else {
      const original = state.pet;
      for (const p of listPets()) {
        state.pet = p; sendInfo(); await wait(1500);
        for (const cmd of ['hello', 'sleep']) {
          command(cmd); await wait(cmd === 'hello' ? 250 : 900);
          await shot(`${p}-${cmd}.png`);
        }
        command('wake');
      }
      state.pet = original; saveState();
    }
    console.log('self-test done');
    app.quit();
  });
}

function toggleVisible() {
  if (!win) return;
  userHidden = win.isVisible();
  if (userHidden) win.hide(); else win.showInactive();
  buildTray();
}

function switchPet(name) {
  state.pet = name; saveState(); sendInfo(); buildTray();
}
function setSetting(key, value) {
  state.settings[key] = value; saveState(); sendSettings(); buildTray();
  if (key === 'showInFullscreen') { fullscreenHidden = !value; checkFullscreen(); if (value && !userHidden && win) win.showInactive(); }
}
function setReminder(key, on) {
  state.settings.reminders[key] = on; saveState(); sendSettings(); buildTray();
}
function setScale(s) {
  state.scale = Math.round(Math.max(0.4, Math.min(2.5, s)) * 100) / 100;
  saveState(); sendSettings();
}

/* ---------- menus ---------- */
function settingsMenu() {
  const s = state.settings;
  return [
    { label: 'Quiet mode (for videos and meetings)', type: 'checkbox', checked: s.quiet, click: (i) => setSetting('quiet', i.checked) },
    {
      label: 'Size',
      submenu: [0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => ({
        label: `${Math.round(v * 100)}%`, type: 'radio', checked: v === state.scale, click: () => setScale(v),
      })).concat([{ type: 'separator' }, { label: 'Tip: hold Ctrl and scroll on the pet', enabled: false }]),
    },
    {
      label: 'Stay put (no wandering or jumping)', type: 'checkbox', checked: s.stayPut,
      click: (i) => setSetting('stayPut', i.checked),
    },
    {
      label: 'Jump onto windows by itself',
      submenu: ['off', 'rarely', 'sometimes', 'often'].map((v) => ({
        label: v[0].toUpperCase() + v.slice(1), type: 'radio', checked: s.windowJumps === v,
        click: () => setSetting('windowJumps', v),
      })),
    },
    {
      label: 'Nap when I leave the computer', type: 'checkbox', checked: s.sleepWhenAway,
      click: (i) => setSetting('sleepWhenAway', i.checked),
    },
    {
      label: 'Reminders',
      submenu: [
        { label: 'Drink water (every 45 min)', type: 'checkbox', checked: s.reminders.water, click: (i) => setReminder('water', i.checked) },
        { label: 'Stand up and stretch (every hour)', type: 'checkbox', checked: s.reminders.stretch, click: (i) => setReminder('stretch', i.checked) },
        { label: 'Meal times (12:00 and 18:30)', type: 'checkbox', checked: s.reminders.meals, click: (i) => setReminder('meals', i.checked) },
      ],
    },
  ];
}

function panelItems() {
  return [
    { label: 'Pocket…', click: () => openPanel('pocket') },
    { label: 'Calendar & timeline…', click: () => openPanel('calendar') },
    { label: 'Notes, alarms and to-dos…', click: () => openPanel('notes') },
    { label: 'Find files…', accelerator: FIND_SHORTCUT, click: () => openPanel('finder') },
    { label: 'Settings…', click: () => openPanel('settings') },
  ];
}

function petMenu() {
  return {
    label: 'Pet',
    submenu: listPets().map((p) => ({
      label: p, type: 'radio', checked: p === state.pet, click: () => switchPet(p),
    })),
  };
}

// Right-click on the pet. ctx comes from the page: what the pet is doing now.
function buildPetMenu(ctx) {
  const { pet, forms } = petInfo();
  const nextForm = forms.length > 1 ? forms[(forms.indexOf(state.pet) + 1) % forms.length] : null;
  const items = [];
  if (ctx.state === 'sleep') items.push({ label: 'Wake up', click: () => command('wake') });
  if (ctx.state === 'peek') items.push({ label: 'Come out', click: () => command('unpeek') });
  if (nextForm) items.push({ label: `Change into ${nextForm}   (double-click)`, click: () => command('morph', nextForm) });
  if (ctx.state !== 'sleep') items.push({ label: 'Sleep', click: () => command('sleep') });
  items.push({
    label: 'Actions',
    submenu: [
      { label: 'Be happy', click: () => command('hello') },
      { label: 'Walk a lap', click: () => command('lap') },
      { label: 'Jump onto a window', enabled: !!ctx.canJumpUp, click: () => command('jumpUp') },
      { label: 'Jump down', visible: !!ctx.onWindow, click: () => command('jumpDown') },
      { label: 'Hide at the screen edge', click: () => command('peek') },
      { label: 'Walk round the screen', click: () => command('edgewalk') },
      { type: 'separator' },
      { label: 'Tilt head', click: () => command('tilt') },
      { label: 'Eat', click: () => command('eat') },
      { label: 'Read a book', visible: !!pet.def.activityRig, click: () => command('read') },
      { label: 'Sing', click: () => command('sing') },
      { label: 'Fly', click: () => command('fly') },
      { label: 'Curl into a ball', click: () => command('ball') },
      { label: 'Pet her (middle-click)', click: () => command('hand') },
    ],
  });
  items.push({ type: 'separator' }, ...panelItems(), { type: 'separator' }, ...settingsMenu(), { type: 'separator' }, petMenu());
  items.push({ label: 'Hide pet', accelerator: HIDE_SHORTCUT, click: toggleVisible });
  items.push({ label: 'Quit', role: 'quit' });
  return Menu.buildFromTemplate(items);
}
function showPetMenu(ctx) { buildPetMenu(ctx).popup({ window: win }); }

function makeTrayIcon() {
  const file = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', file));
  if (process.platform === 'darwin') img.setTemplateImage(true);
  return img;
}

function buildTray() {
  if (!tray) {
    tray = new Tray(makeTrayIcon());
    tray.setToolTip('Desk Pet');
    tray.on('click', () => { if (process.platform !== 'darwin') toggleVisible(); });
  }
  const visible = win && win.isVisible();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: visible ? 'Hide pet' : 'Show pet', accelerator: HIDE_SHORTCUT, click: toggleVisible },
    { label: 'Call pet to the middle', click: () => command('recall') },
    { label: 'Sleep', click: () => command('sleep') },
    { label: 'Wake up', click: () => command('wake') },
    { type: 'separator' },
    petMenu(),
    ...panelItems(),
    ...settingsMenu(),
    { type: 'separator' },
    { label: 'Open pets folder…', click: () => shell.openPath(PETS_DIR) },
    { label: 'Reload pet files', click: () => sendInfo() },
    {
      label: 'Start at login',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Quit', role: 'quit' },
  ]));
}

/* ---------- panel windows: settings, notes, find files ---------- */
function visitNext() {
  const displays=screen.getAllDisplays();
  if(displays.length<2)return false;
  state.display=displays[(displays.findIndex(d=>d.id===petDisplay().id)+1)%displays.length].id;
  saveState();refit();command('recall');return true;
}
const clearClips=require('./lib/pocket')({panels,petDisplay,move:visitNext,overlay:()=>win,command});
ipcMain.on('pet:correction',e=>{
  if(Object.values(panels).some(p=>p.webContents===e.sender) && state.settings.typeAlong!=='off')command('correct');
});
ipcMain.on('pet:explore',e=>{
  if(e.sender===win?.webContents && state.settings.explore && !state.settings.quiet && !state.settings.stayPut)visitNext();
});
const PANEL_SIZE = { calendar:[820,640], pocket:[560,670], settings: [440, 620], notes: [400, 600], finder: [560, 600] };
function openPanel(name) {
  if (!PANEL_SIZE[name]) return;
  const open = panels[name];
  if (open && !open.isDestroyed()) { open.show(); open.focus(); return; }
  const [width, height] = PANEL_SIZE[name];
  const p = new BrowserWindow({
    width, height, minWidth: 340, minHeight: 360, show: false,
    title: { calendar:'Calendar & timeline', pocket:'Pocket', settings: 'Desk Pet Settings', notes: 'Notes', finder: 'Find files' }[name],
    backgroundColor: '#FFF8EE',
    webPreferences: { preload: path.join(__dirname, 'panel-preload.js') },
  });
  p.setMenuBarVisibility(false);
  p.loadFile(path.join(__dirname, 'renderer', 'panels', `${name}.html`));
  p.once('ready-to-show', () => { p.show(); if (process.platform === 'darwin') app.focus({ steal: true }); });
  p.on('closed', () => { if(name==='pocket')clearClips(); delete panels[name]; });
  panels[name] = p;
  if (name === 'finder') finder.build();
}
function panelState() {
  return {
    settings: state.settings, scale: state.scale, notes: state.notes, pet: state.pet, pets: listPets(),
    openAtLogin: app.getLoginItemSettings().openAtLogin, now: Date.now(),
    calendar: state.calendar, maxAlarms: MAX_ALARMS, maxTodos: MAX_TODOS,
  };
}
function sendPanels() {
  for (const p of Object.values(panels)) if (!p.isDestroyed()) p.webContents.send('panel:state', panelState());
}

/* ---------- notes: alarms, to-dos, focus timer, end of the day ---------- */
const newId = () => Math.random().toString(36).slice(2, 9);
function saveNotes() { saveState(); sendPanels(); updateClouds(); }

function addAlarm(at, text, daily) {
  const { alarms } = state.notes;
  if (alarms.length >= MAX_ALARMS) return { error: `Up to ${MAX_ALARMS} alarms. Remove one first.` };
  if (!(at > Date.now())) return { error: 'That time has already passed.' };
  const alarm = { id: newId(), at, text: (text || '').slice(0, 80) || 'Time!', ...(daily ? { daily: true } : {}) };
  alarms.push(alarm); alarms.sort((a, b) => a.at - b.at);
  saveNotes();
  return { alarm };
}
function fmtLeft(ms) {
  const m = Math.max(0, Math.ceil(ms / 60e3));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}
function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1e3));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

let lastClouds = '';
function updateClouds() {
  const now = Date.now();
  const clouds = [];
  const upcoming = calendar.countdown(state.calendar, now);
  if (upcoming) {
    const title = Array.from(upcoming.title);
    clouds.push({kind:'calendar', text:'📅 '+fmtLeft(calendar.at(upcoming)-now)+' · '+title.slice(0,20).join('')+(title.length>20?'…':'')});
  }
  const n = state.notes;
  if (n.focus) clouds.push({ kind: 'focus', until:n.focus.until, duration:n.focus.duration, text: `⏳ ${n.focus.label || 'Focus'} ${fmtClock(n.focus.until - now)}` });
  const ow = /^(\d{1,2}):(\d{2})$/.exec(state.settings.offWork || '');
  if (ow) {
    const end = new Date(); end.setHours(Number(ow[1]), Number(ow[2]), 0, 0);
    const left = end.getTime() - now;
    if (left > 0 && left <= 60 * 60e3) clouds.push({ kind: 'offwork', text: `🏠 Home in ${fmtLeft(left)}` });
  }
  for (const t of n.todos) if (t.pinned && !t.done) clouds.push({ kind: 'todo', text: `☐ ${t.text}` });
  const key = JSON.stringify(clouds);
  if (key !== lastClouds) { lastClouds = key; send('pet:clouds', clouds.slice(0, 4)); }
}

ipcMain.handle('calendar:change', (e, action, input) => {
  if (e.sender !== panels.calendar?.webContents) return {error:'Open Calendar first.'};
  const previous = state.calendar;
  try { state.calendar = calendar.change(previous, action, input); }
  catch (err) { return {error:err.message}; }
  if (!saveState()) {
    state.calendar = previous;
    return {error:'Could not save your calendar. Check available disk space.'};
  }
  sendPanels(); updateClouds();
  return {};
});
let nextCalendarBubble = 0, petReady = false;
ipcMain.on('pet:ready', e => { if (e.sender === win?.webContents) petReady = true; });
function tickCalendar(now) {
  if (!petReady || now < nextCalendarBubble || !win?.isVisible() || win.webContents.isLoading()) return;
  const alert = calendar.nextAlert(state.calendar, now);
  if (!alert) return;
  command('alarm', alert.text);
  alert.item[alert.flag] = true;
  nextCalendarBubble = now + 10500;
  saveState(); sendPanels();
}

const said = {}; // the day each once-a-day message was last said
function tickNotes() {
  const now = Date.now();
  const n = state.notes;
  const due = n.alarms.filter((a) => a.at <= now);
  if (due.length) {
    for (const a of due) {
      const next = new Date(a.at); // by calendar day, so clock changes don't shift it
      while (a.daily && next.getTime() <= now) next.setDate(next.getDate() + 1);
      a.at = next.getTime();
    }
    n.alarms = n.alarms.filter((a) => a.at > now).sort((a, b) => a.at - b.at);
    due.forEach((a) => command('alarm', `⏰ ${a.text}`));
    saveNotes();
  }
  if (n.focus && n.focus.until <= now) {
    command('alarm', `✅ ${n.focus.label || 'Focus'} done! Take a break~`);
    n.focus = null; saveNotes();command('celebrate');
  }
  for (const [key, text] of [['offWork', '🏠 Time to go home!'], ['bedtime', '🌙 It\'s late. Time for bed~']]) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(state.settings[key] || '');
    const d = new Date();
    if (m && d.getHours() === Number(m[1]) && d.getMinutes() === Number(m[2]) && said[key] !== d.toDateString()) {
      said[key] = d.toDateString(); command('alarm', text);
    }
  }
  tickCalendar(now);
  updateClouds();
}

ipcMain.handle('panel:get', () => panelState());
ipcMain.handle('panel:set', (_e, key, value) => {
  if (key === 'scale') setScale(Number(value));
  else if (key === 'pet') { if (listPets().includes(value)) switchPet(value); }
  else if (key === 'openAtLogin') app.setLoginItemSettings({ openAtLogin: !!value });
  else if (key.startsWith('reminders.')) setReminder(key.split('.')[1], !!value);
  else if (key.startsWith('sound.')) { state.settings.sound[key.split('.')[1]] = value; saveState(); sendSettings(); }
  else if (key === 'helpers') setSetting('helpers', Math.max(0, Math.min(12, Math.round(Number(value)))));
  else if (key === 'activity') setSetting('activity', Math.max(0, Math.min(100, Number(value))));
  else if (key === 'offWork' || key === 'bedtime') setSetting(key, /^\d{1,2}:\d{2}$/.test(value) ? value : '');
  else if (key in DEFAULT_SETTINGS) setSetting(key, value);
  sendPanels(); updateClouds();
  return panelState();
});
ipcMain.handle('panel:test-sound', () => command('hello'));
ipcMain.handle('notes:add-alarm', (_e, text) => {
  const r = parseTime(String(text || ''));
  if (!r) return { error: 'Add a time, e.g. "10m tea", "15:00 meeting", "every day 9:00 vitamins", "明天下午3点 开会".' };
  return addAlarm(r.at, r.text, r.daily);
});
ipcMain.handle('notes:add-alarm-in', (_e, minutes, text) => addAlarm(Date.now() + Number(minutes) * 60e3, text));
ipcMain.handle('notes:remove-alarm', (_e, id) => { state.notes.alarms = state.notes.alarms.filter((a) => a.id !== id); saveNotes(); });
ipcMain.handle('notes:add-todo', (_e, text) => {
  text = String(text || '').trim().slice(0, 60);
  if (!text) return { error: 'Type a to-do first.' };
  if (state.notes.todos.filter((t) => !t.done).length >= MAX_TODOS) return { error: `Up to ${MAX_TODOS} to-dos. Finish one first!` };
  state.notes.todos.push({ id: newId(), text, done: false, pinned: false });
  saveNotes();
  return {};
});
ipcMain.handle('notes:toggle-todo', (_e, id, field) => {
  const t = state.notes.todos.find((x) => x.id === id);
  if (t && (field === 'done' || field === 'pinned')) {
    t[field] = !t[field];
    if (field === 'done' && t.done) { t.pinned = false; command('found', 'Well done! ♥'); }
  }
  saveNotes();
});
ipcMain.handle('notes:remove-todo', (_e, id) => { state.notes.todos = state.notes.todos.filter((t) => t.id !== id); saveNotes(); });
ipcMain.handle('notes:focus', (_e, minutes, label) => {
  state.notes.focus = minutes ? { duration:Number(minutes)*60000, until: Date.now() + Number(minutes) * 60e3, label: String(label || '').slice(0, 30) } : null;
  saveNotes();
});
function insideRoots(p) { return typeof p === 'string' && finder.ROOTS.some((r) => p.startsWith(r + path.sep)); }
ipcMain.handle('finder:search', (_e, q) => finder.search(String(q || '')));
ipcMain.handle('finder:recent', () => finder.recent());
ipcMain.handle('finder:open', (_e, p) => { if (insideRoots(p)) { shell.openPath(p); command('found', 'Here you go!'); } });
ipcMain.handle('finder:reveal', (_e, p) => { if (insideRoots(p)) shell.showItemInFolder(p); });
ipcMain.handle('finder:copy', (_e, p) => { if (insideRoots(p)) clipboard.writeText(p); });

/* ---------- messages from the page ---------- */
ipcMain.handle('pet:get-info', () => petInfo());
ipcMain.on('pet:bond', event => {
  if (event.sender !== win?.webContents) return;
  state.settings.bond = Math.min(9999, state.settings.bond + 1);
  saveState(); sendPanels();
});
ipcMain.on('pet:typing', (event, mode) => {
  if (event.sender === win?.webContents && ['off', 'active', 'always'].includes(mode)) setSetting('typeAlong', mode);
});
ipcMain.handle('pet:get-windows', () => perches(lastWindows));
ipcMain.on('pet:capture', (_e, capture) => {
  if (win) win.setIgnoreMouseEvents(!capture, { forward: true });
});
ipcMain.on('pet:save-x', (_e, x) => { state.x = Math.round(x); saveState(); });
ipcMain.on('pet:menu', (_e, ctx) => showPetMenu(ctx || {}));
ipcMain.on('pet:switch', (_e, name) => { if (listPets().includes(name)) switchPet(name); });
ipcMain.on('pet:set-scale', (_e, s) => setScale(s));
ipcMain.on('pet:quiet', (_e, on) => setSetting('quiet', !!on));
// dragged past the edge of the screen: if there's a monitor there, she goes to it
ipcMain.on('pet:cross', (_e, x, y) => {
  const here = petDisplay();
  const d = screen.getDisplayNearestPoint({ x: Math.round(here.bounds.x + Number(x)), y: Math.round(here.bounds.y + Number(y)) });
  if (d.id === here.id) return;
  state.display = d.id; saveState(); refit();
});
ipcMain.on('panel:open', (_e, name) => openPanel(name));

/* ---------- app ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win && !win.isVisible()) toggleVisible();
    command('hello');
  });
  app.whenReady().then(() => {
    if (process.platform === 'darwin' && app.dock) app.dock.hide();
    const absent=Date.now()-Number(state.lastVisit||Date.now());
    state.lastVisit=Date.now();
    app.on('before-quit',()=>{state.lastVisit=Date.now();saveState();});
    createWindow();
    win.webContents.once('did-finish-load',()=>{
      if(absent>48*3600000)setTimeout(()=>command('reunion'),2500);
    });
    powerMonitor.on('on-battery',()=>command('power','Battery time. Let’s save energy!'));
    powerMonitor.on('on-ac',()=>command('power','Charging up! ⚡'));
    buildTray();
    startWindowHelper();
    syncRhythm();
    app.on('will-quit', () => { rhythm?.kill(); playback?.kill(); });
    globalShortcut.register(HIDE_SHORTCUT, toggleVisible);
    globalShortcut.register(FIND_SHORTCUT, () => openPanel('finder'));
    // seconds since you last touched the mouse or keyboard
    setInterval(() => send('pet:user-idle', powerMonitor.getSystemIdleTime()), 1000);
    setInterval(tickNotes, 1000);
    win.webContents.on('did-finish-load', () => { lastClouds = ''; updateClouds(); });
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
