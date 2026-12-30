// Feature test, run with: DESKPET_SNAPSHOT=<folder> DESKPET_TEST=tools/test-features.js npm start
const path = require('path');
const { screen } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');

module.exports = async ({ win, wait, command, switchPet, buildPetMenu, state }) => {
  // no wandering / napping by itself while testing
  const saved = JSON.parse(JSON.stringify(state.settings));
  Object.assign(state.settings, { stayPut: true, sleepWhenAway: false, helpers: 0 });
  win.webContents.send('pet:settings', { settings: state.settings, scale: state.scale });
  const out = process.env.DESKPET_SNAPSHOT;
  const js = (code) => win.webContents.executeJavaScript(code);
  const pet = () => js('({s: __deskpet.state, x: Math.round(__deskpet.x), y: Math.round(__deskpet.y), perch: __deskpet.perch && __deskpet.perch.id, peek: !!__deskpet.peek})');
  const log = (tag, v) => console.log(`[test] ${tag}: ${JSON.stringify(v)}`);
  const snap = async (file, x, y) => {
    const img = await win.webContents.capturePage({ x: Math.max(0, x - 200), y: Math.max(0, y - 230), width: 400, height: 260 });
    fs.writeFileSync(path.join(out, file), img.toPNG());
  };
  const click = async (x, y, n = 1) => {
    win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    await wait(60);
    for (let i = 1; i <= n; i++) {
      win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: i });
      win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: i });
      await wait(120);
    }
  };

  switchPet('bunny-girl'); await wait(1200);
  let p = await pet(); log('start', p);

  // 0. the window lines up with the screen, or the floor would be off screen
  const same = () => JSON.stringify(win.getBounds()) === JSON.stringify(screen.getPrimaryDisplay().bounds);
  log('window lines up with screen', same());
  screen.emit('display-metrics-changed'); await wait(500);
  log('still lines up after a display change', same());

  // 0b. the eyes and head follow the cursor, and the picture really changes
  const lookAt = async (dx, file) => {
    for (let i = 0; i < 8; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x + dx + i), y: p.y - 90 }); await wait(100); }
    await snap(file, p.x, p.y);
    return js('__deskdebug.looking()');
  };
  const left = await lookAt(-110, '0-look-left.png'); const right = await lookAt(300, '0-look-right.png');
  log('follows the cursor', left.eyes < -0.3 && left.head < -0.3 && right.eyes > 0.3 && right.head > 0.3);

  // 1. double-click switches form
  await click(p.x, p.y - 60, 2); await wait(900);
  p = await pet(); await snap('1-morphed.png', p.x, p.y);
  log('form after double-click', await js('__deskdebug.petName()'));

  // 2. window sitting: open a test window, jump onto it, follow it, fall when it closes
  const tw = spawn(process.execPath, [path.join(__dirname, 'test-window.js')], { stdio: 'ignore' });
  await wait(1500);
  log('perches seen', await js('__deskdebug.perches()'));
  const testId = await js('(__deskdebug.perches().find(p => p.x === __deskdebug.perches().map(q => q.x).find(x => x >= 290 && x <= 310)) || {}).id');
  log('test window id', testId);
  log('jumped', await js(`__deskdebug.jumpToWindow(${testId})`)); await wait(1300);
  p = await pet(); log('after jumpUp', p); await snap('2-on-window.png', p.x, p.y);
  await wait(2500);
  p = await pet(); log('after window moved', p); await snap('3-followed.png', p.x, p.y);
  await wait(3500);
  p = await pet(); log('after window closed', p);
  tw.kill();

  // 3. hide at the screen edge, then click to come out
  command('peek'); await wait(800);
  p = await pet(); log('peek', p);
  const edgeX = await js('__deskpet.peek.side < 0 ? 0 : innerWidth');
  await snap('4-peek.png', edgeX, p.y + 40);
  await click(edgeX === 0 ? 12 : edgeX - 12, p.y - 20); await wait(1200);
  log('after clicking peek', await pet());

  // 4. the right-click menu builds, with the right items for the situation
  const labels = (m) => m.items.map((i) => (i.submenu ? `${i.label} ▸ [${labels(i.submenu).join(', ')}]` : i.label)).filter(Boolean);
  log('menu (awake, on floor)', labels(buildPetMenu({ state: 'idle', onWindow: false, canJumpUp: true })));
  log('menu (asleep)', labels(buildPetMenu({ state: 'sleep' })).slice(0, 3));
  state.settings = saved;
};
