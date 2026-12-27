// A window that shows the game. The game itself is the web folder at the top of the project.
const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = app.isPackaged ? path.join(__dirname, 'web') : path.join(__dirname, '..', 'web');
const HOME = 'roost://game/index.html';
const SYSTEM = process.platform === 'darwin' ? 'Mac' : 'Windows';

// A private address for the packed files, so saved games stay put from one version to the next.
protocol.registerSchemesAsPrivileged([{ scheme: 'roost', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Remember the size and place of the window.
const placeFile = () => path.join(app.getPath('userData'), 'window.json');
function lastPlace() {
  try {
    const p = JSON.parse(fs.readFileSync(placeFile(), 'utf8'));
    return [p.width, p.height].every(Number.isInteger) ? p : {};
  } catch { return {}; }
}

function openWindow() {
  const place = lastPlace();
  const win = new BrowserWindow({
    width: 1100, height: 820, ...place, minWidth: 360, minHeight: 560,
    title: 'Roost', backgroundColor: '#2f5c88', autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  // The page reads this to know which version of the app it is running in.
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} Roost${SYSTEM}/${app.getVersion()}`);
  win.on('close', () => {
    try { fs.writeFileSync(placeFile(), JSON.stringify(win.getNormalBounds())); } catch { /* not worth stopping for */ }
  });
  // The window only ever shows the game. Links to other sites, such as downloads, open in the browser,
  // and the feedback button opens the email program.
  const outside = url => { if (/^(https:\/\/|mailto:)/.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('roost://game/')) { e.preventDefault(); outside(url); } });
  win.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    protocol.handle('roost', request => {
      const file = path.normalize(path.join(WEB, decodeURIComponent(new URL(request.url).pathname)));
      if (!file.startsWith(WEB + path.sep)) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(file).toString()).catch(() => new Response('Not found', { status: 404 }));
    });
    // Mac needs a menu for copy, paste and quit. Windows does without one.
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
    openWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
