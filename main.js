// Desk Pet: main process.
// One transparent, always-on-top window covers the primary screen. Mouse clicks
// pass through it everywhere except on the pet itself (the page decides that
// pixel by pixel and tells us via 'pet:capture').
const {
  app, BrowserWindow, screen, ipcMain,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const PETS_DIR = path.join(__dirname, 'pets');
let win = null;

/* ---------- pets ---------- */
function loadPet(name) {
  const dir = path.join(PETS_DIR, name);
  const def = JSON.parse(fs.readFileSync(path.join(dir, 'pet.json'), 'utf8'));
  return { name, def, baseUrl: pathToFileURL(dir + path.sep).href };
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
  return {
    pet: loadPet('mochi'), screen: screenInfo(),
  };
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}
function sendInfo() { send('pet:info', petInfo()); }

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

  const refit = () => {
    if (!win) return;
    win.setBounds(screenInfo().bounds);
    sendInfo();
  };
  screen.on('display-metrics-changed', refit);
  screen.on('display-added', refit);
  screen.on('display-removed', refit);
}

/* ---------- messages from the page ---------- */
ipcMain.handle('pet:get-info', () => petInfo());
ipcMain.on('pet:capture', (_e, capture) => {
  if (win) win.setIgnoreMouseEvents(!capture, { forward: true });
});

/* ---------- app ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (process.platform === 'darwin' && app.dock) app.dock.hide();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
