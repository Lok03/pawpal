// A plain window for the feature test: appears, moves after 4 s, closes after 7 s.
const { app, BrowserWindow, screen } = require('electron');
app.whenReady().then(() => {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = new BrowserWindow({ x: wa.x + 300, y: wa.y + 300, width: 520, height: 300, backgroundColor: '#dfe8f0', title: 'test window' });
  w.loadURL('data:text/html,<h2 style="font-family:sans-serif;margin:40px">Test window for Desk Pet</h2>');
  setTimeout(() => w.setPosition(wa.x + 520, wa.y + 300), 4000);
  setTimeout(() => app.quit(), 7000);
});
