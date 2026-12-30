// Tests for the newer features. Run with: npm run test-new
const path = require('path');
const fs = require('fs');

module.exports = async ({ win, wait, command, switchPet, state, openPanel, panels, buildPetMenu }) => {
  const out = process.env.DESKPET_SNAPSHOT;
  const js = (code) => win.webContents.executeJavaScript(code);
  const st = () => js('__deskdebug.state()');
  const log = (tag, v) => console.log(`[test] ${tag}: ${JSON.stringify(v)}`);
  const snap = async (file, w = 420, h = 300, dy = 0) => {
    const p = await st();
    const img = await win.webContents.capturePage({ x: Math.max(0, p.x - w / 2), y: Math.max(0, p.y - h + 30 + dy), width: w, height: h });
    fs.writeFileSync(path.join(out, file), img.toPNG());
  };
  const mouse = (type, x, y, button = 'left', clickCount = 1) => win.webContents.sendInputEvent({ type, x, y, button, clickCount });
  const savedSettings = JSON.parse(JSON.stringify(state.settings));
  const savedNotes = JSON.parse(JSON.stringify(state.notes));
  const savedScale = state.scale;

  switchPet('bunny-girl'); await wait(1500);
  state.settings.helpers = 3; state.settings.stayPut = true; state.settings.sleepWhenAway = false; command('wake');
  win.webContents.send('pet:settings', { settings: state.settings, scale: 1 });
  await wait(4500);
  log('helpers out', await js('__deskdebug.helpers()'));
  await snap('n01-helpers.png', 700, 300);

  // poses
  for (const [cmd, ms] of [['tilt', 1200], ['sing', 1500], ['eat', 3500], ['fly', 2500]]) {
    command(cmd); await wait(ms);
    log(cmd, await st()); await snap(`n02-${cmd}.png`, 500, cmd === 'fly' ? 480 : 300);
    await wait(cmd === 'fly' ? 6000 : cmd === 'eat' ? 6000 : 4500);
  }
  log('after meal', await st());

  // sleep: yawn then sleep on a cushion
  command('sleep'); await wait(800); log('yawning', await st()); await snap('n03-yawn.png');
  await wait(2200); log('asleep', await st()); await snap('n04-sleep-cushion.png', 600);
  log('helpers while asleep', (await js('__deskdebug.helpers()')).map((h) => h.state));
  command('wake'); await wait(1200);

  // ball form
  command('ball'); await wait(1200); log('ball', await st()); await snap('n05-ball.png');
  let p = await st();
  mouse('mouseMove', p.x, p.y - 15); await wait(80);
  mouse('mouseDown', p.x, p.y - 15, 'left', 1); mouse('mouseUp', p.x, p.y - 15, 'left', 1); await wait(120);
  mouse('mouseDown', p.x, p.y - 15, 'left', 2); mouse('mouseUp', p.x, p.y - 15, 'left', 2); await wait(1200);
  log('double-click ball unfolds', await st());

  // scruff drag with swing, then a gentle drop -> turn round
  p = await st();
  const gy = p.y - 150;
  mouse('mouseMove', p.x, gy); await wait(80);
  mouse('mouseDown', p.x, gy);
  for (let i = 1; i <= 12; i++) { mouse('mouseMove', p.x + i * 25, gy - 150 - i * 4); await wait(16); }
  await wait(60); log('dragging', await st()); await snap('n06-scruff.png', 420, 380, -160);
  log('swing angle', await js('__deskpet.swing.toFixed(3)'));
  await wait(400); mouse('mouseUp', p.x + 300, gy - 198); await wait(250);
  log('dropped', await st()); await wait(600); log('after landing', await st()); await wait(1500);

  // fan menu
  p = await st();
  mouse('mouseMove', p.x, p.y - 80); await wait(80);
  mouse('mouseDown', p.x, p.y - 80, 'right'); mouse('mouseUp', p.x, p.y - 80, 'right');
  win.webContents.sendInputEvent({ type: 'contextMenu', x: p.x, y: p.y - 80 });
  await wait(500);
  log('radial open', await js('Radial.isOpen()'));
  log('radial items', await js('[...document.querySelectorAll(".radial-btn .lb")].map(e => e.textContent)'));
  await snap('n07-radial.png', 520, 420, -40);
  await js('[...document.querySelectorAll(".radial-btn")].find(b => b.textContent.includes("Actions")).click()'); await wait(400);
  log('actions sub-menu', await js('[...document.querySelectorAll(".radial-btn .lb")].map(e => e.textContent)'));
  await snap('n08-radial-actions.png', 560, 440, -40);
  await js('document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}))'); await wait(200);
  log('radial closed by Esc', !(await js('Radial.isOpen()')));

  // petting hand
  command('hand'); await wait(300);
  p = await st();
  const headY = await js('__deskpet.y - 0.85 * (__deskpet.ball ? 0 : 1) * 160');
  for (let i = 0; i < 40; i++) { mouse('mouseMove', p.x + (i % 2 ? 30 : -30), headY); await wait(20); }
  log('petting', await st()); await snap('n09-petting.png');
  mouse('mouseDown', p.x, headY); for (let i = 1; i <= 6; i++) { mouse('mouseMove', p.x, headY + i * 12); await wait(30); }
  log('squash amount', await js('__deskpet.squash')); await snap('n10-squash.png');
  mouse('mouseUp', p.x, headY + 72); await wait(300);
  command('hand'); await wait(300); log('hand off', (await st()).hand === false);

  // helpers: merge two, burst, slingshot, sneeze
  await wait(1500);
  const api = '__deskdebug.helperApi';
  let hs = await js('__deskdebug.helpers()');
  log('helper states', hs.map((h) => h.state));
  const merged = await js(`(() => { const l = ${api}.list().filter(h => h.state==='idle'||h.state==='nap'); if (l.length < 2) return 'not enough'; const [a,b] = l; ${api}.grab(a); a.x = b.x + 4; a.y = b.y; return ${api}.release(a, 0, 0); })()`);
  log('merge', merged); await wait(1500);
  hs = await js('__deskdebug.helpers()'); log('after merge', hs.map((h) => `L${h.level}:${h.state}`));
  await snap('n11-merged.png', 700);
  log('burst', await js(`(() => { const h = ${api}.list().find(h => h.level > 1); return h ? ${api}.burst(h) : 'none'; })()`));
  await wait(2500); log('after burst', (await js('__deskdebug.helpers()')).map((h) => `L${h.level}:${h.state}`));
  log('sneeze', await js(`(() => { const h = ${api}.list().find(h => h.state === 'idle'); if (!h) return 'none'; ${api}.sneeze(h); return h.id; })()`));
  await wait(1200);
  log('slingshot', await js(`(() => { const h = ${api}.list().find(h => h.state === 'idle' || h.state==='nap'); if (!h) return 'none'; ${api}.aim(h); return h.id; })()`));
  await wait(200); mouse('mouseMove', 300, 700); await wait(200); await snap('n12-aim.png', 800, 400);
  mouse('mouseDown', 300, 700); mouse('mouseUp', 300, 700); await wait(250);
  log('after fire', (await js('__deskdebug.helpers()')).map((h) => `${h.state}@${h.x},${h.y}`));
  await wait(2500);
  command('helpersBack'); await wait(1500); log('called back', await js('__deskdebug.helpers().length'));

  // walking round the screen
  command('edgewalk'); await wait(300);
  const W = await js('innerWidth');
  await js('__deskpet.edge.s = __deskpet.edge.s + (innerWidth - __deskpet.x) + 300'); await wait(100);
  const ep = await js('({x: Math.round(__deskpet.x), s: Math.round(__deskpet.edge.s)})');
  log('edgewalk on right wall', ep);
  let img = await win.webContents.capturePage({ x: W - 260, y: 0, width: 260, height: 1000 });
  fs.writeFileSync(path.join(out, 'n13-edge-wall.png'), img.toPNG());
  await js('__deskpet.edge.s += 1000 + 300'); await wait(100);
  img = await win.webContents.capturePage({ x: 0, y: 0, width: W, height: 260 });
  fs.writeFileSync(path.join(out, 'n14-edge-top.png'), img.toPNG());
  await js('__deskpet.edge.s = __deskpet.edge.end - 1'); await wait(500); log('edgewalk done', await st());

  // notes: alarms, to-dos, clouds, focus
  state.notes = { alarms: [], todos: [], focus: null };
  const { ipcMain } = require('electron');
  const call = (ch, ...a) => ipcMain._invokeHandlers.get(ch)({}, ...a);
  log('alarm parse', await call('notes:add-alarm', '1m test alarm'));
  log('alarm bad', await call('notes:add-alarm', 'no time here'));
  await call('notes:add-todo', 'Finish README'); await call('notes:add-todo', 'Draw sleep pose');
  await call('notes:toggle-todo', state.notes.todos[0].id, 'pinned');
  await call('notes:focus', 25, 'Writing');
  await wait(1500);
  log('clouds', (await st()).clouds); await snap('n15-clouds.png', 420, 380);
  state.notes.alarms[0].at = Date.now() + 500; await wait(1800);
  log('alarm fired; alarms left', state.notes.alarms.length);
  log('bubble', await js('document.getElementById("bubble").textContent'));
  await snap('n16-alarm.png', 420, 380);

  // panels
  for (const name of ['settings', 'notes', 'finder']) {
    openPanel(name); await wait(name === 'finder' ? 3500 : 1500);
    const pw = panels[name];
    if (name === 'finder') { await pw.webContents.executeJavaScript('document.getElementById("q").value = "bunny"; document.getElementById("q").dispatchEvent(new Event("input"))'); await wait(1500); }
    const shot = await pw.webContents.capturePage();
    fs.writeFileSync(path.join(out, `p-${name}.png`), shot.toPNG());
    log(`panel ${name}`, await pw.webContents.executeJavaScript('document.body.innerText.slice(0, 160).replace(/\\n+/g, " | ")'));
    pw.close();
  }

  // native "More" menu
  const labels = (m) => m.items.map((i) => (i.submenu ? `${i.label} ▸ [${labels(i.submenu).join(', ')}]` : i.label)).filter(Boolean);
  log('more menu actions', labels(buildPetMenu({ state: 'idle' })).find((l) => l.startsWith('Actions')));

  // put everything back
  state.settings = savedSettings; state.notes = savedNotes; state.scale = savedScale;
  fs.writeFileSync(path.join(require('electron').app.getPath('userData'), 'state.json'), JSON.stringify(state, null, 2));
};
