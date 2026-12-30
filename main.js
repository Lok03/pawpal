// Desk Pet: main process.
// One transparent, always-on-top window covers the primary screen. Mouse clicks
// pass through it everywhere except on the pet itself (the page decides that
// pixel by pixel and tells us via 'pet:capture').
const {
  app, BrowserWindow, Tray, Menu, screen, globalShortcut, ipcMain, nativeImage, shell, powerMonitor,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const PETS_DIR = path.join(__dirname, 'pets');
const STATE_FILE = path.join(app.getPath('userData'), 'state.json');
const HIDE_SHORTCUT = 'CommandOrControl+Alt+P';

const DEFAULT_SETTINGS = {
  stayPut: false,           // no wandering, no jumping onto windows by itself
  windowJumps: 'sometimes', // off | rarely | sometimes | often
  sleepWhenAway: true,      // nap when you leave the computer
  reminders: { water: false, stretch: false, meals: false },
  helpers: 3,               // little helpers out at once (0-12)
  activity: 50,             // 0 = calm, 100 = always up to something
  sound: { on: false, volume: 0.5 },
  typeAlong: 'off',         // off | active (while you type) | always
  showInFullscreen: false,  // stay visible over full-screen apps and videos
};

let state = { pet: 'mochi', x: null, scale: 1, settings: {} };
try { Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); } catch {}
state.settings = {
  ...DEFAULT_SETTINGS,
  ...state.settings,
  reminders: { ...DEFAULT_SETTINGS.reminders, ...(state.settings || {}).reminders },
  sound: { ...DEFAULT_SETTINGS.sound, ...(state.settings || {}).sound },
};
function saveState() {
  try { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); } catch {}
}

let win = null;
let tray = null;
let lastWindows = [];
let userHidden = false;       // hidden from the menu / shortcut
let fullscreenHidden = false; // hidden because a full-screen app is in front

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
function screenInfo() {
  const d = screen.getPrimaryDisplay();
  const b = d.bounds;
  const wa = d.workArea; // excludes the menu bar / Dock / taskbar
  return {
    bounds: b,
    // all in window (CSS px) coordinates
    floor: wa.y + wa.height - b.y,
    left: wa.x - b.x,
    right: wa.x + wa.width - b.x,
    top: wa.y - b.y,
  };
}

function petInfo() {
  const pets = listPets();
  if (!pets.includes(state.pet)) state.pet = pets[0];
  let pet;
  try { pet = loadPet(state.pet); } catch (e) {
    console.error(`Could not load pet "${state.pet}":`, e.message);
    pet = loadPet('mochi');
  }
  return {
    pet, forms: formsOf(pet), screen: screenInfo(), savedX: state.x, scale: state.scale, settings: state.settings,
  };
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}
function sendInfo() { send('pet:info', petInfo()); }
function sendSettings() { send('pet:settings', { settings: state.settings, scale: state.scale }); }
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
  const d = screen.getPrimaryDisplay();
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
  const b = screen.getPrimaryDisplay().bounds;
  const full = !state.settings.showInFullscreen
    && lastWindows.some((w) => w.x === b.x && w.y === b.y && w.w === b.width && w.h === b.height);
  if (full === fullscreenHidden || !win) return;
  fullscreenHidden = full;
  if (full) win.hide(); else if (!userHidden) win.showInactive();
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
  win.once('ready-to-show', () => win.showInactive());
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') console.log(`[page] ${e.message}`);
  });
  if (process.env.DESKPET_SNAPSHOT) selfTest(process.env.DESKPET_SNAPSHOT);

  const refit = () => {
    if (!win) return;
    win.setBounds(screenInfo().bounds);
    sendInfo();
    send('pet:windows', perches(lastWindows));
  };
  screen.on('display-metrics-changed', refit);
  screen.on('display-added', refit);
  screen.on('display-removed', refit);
}

// Developer check: DESKPET_SNAPSHOT=<folder> npm start
// Cycles through every pet, saves a picture of each around the pet, then quits.
// DESKPET_TEST=<js> runs extra page code instead (see tools/).
function selfTest(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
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
      await steps({ win, wait, shot, command, switchPet, state, buildPetMenu });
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
      label: 'Sound effects', type: 'checkbox', checked: s.sound.on,
      click: (i) => setSetting('sound', { ...s.sound, on: i.checked }),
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
  const { forms } = petInfo();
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
      { label: 'Sing', click: () => command('sing') },
      { label: 'Fly', click: () => command('fly') },
      { label: 'Curl into a ball', click: () => command('ball') },
      { label: 'Pet her (middle-click)', click: () => command('hand') },
    ],
  });
  items.push({ type: 'separator' }, ...settingsMenu(), { type: 'separator' }, petMenu());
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

/* ---------- messages from the page ---------- */
ipcMain.handle('pet:get-info', () => petInfo());
ipcMain.handle('pet:get-windows', () => perches(lastWindows));
ipcMain.on('pet:capture', (_e, capture) => {
  if (win) win.setIgnoreMouseEvents(!capture, { forward: true });
});
ipcMain.on('pet:save-x', (_e, x) => { state.x = Math.round(x); saveState(); });
ipcMain.on('pet:menu', (_e, ctx) => showPetMenu(ctx || {}));
ipcMain.on('pet:switch', (_e, name) => { if (listPets().includes(name)) switchPet(name); });
ipcMain.on('pet:set-scale', (_e, s) => setScale(s));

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
    createWindow();
    buildTray();
    startWindowHelper();
    globalShortcut.register(HIDE_SHORTCUT, toggleVisible);
    // seconds since you last touched the mouse or keyboard
    setInterval(() => send('pet:user-idle', powerMonitor.getSystemIdleTime()), 1000);
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
