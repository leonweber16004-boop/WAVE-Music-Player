const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');

// Keep Chromium's persistent profile in the same Windows user-data location
// across app upgrades. Do not change this folder name in later releases,
// otherwise IndexedDB/localStorage (including imported MP3 blobs) may appear missing.
const stableUserDataPath = path.join(app.getPath('appData'), 'wave-music-player');
app.setPath('userData', stableUserDataPath);

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    title: 'WAVE Music Player',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
