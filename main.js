const { app, BrowserWindow, Menu, dialog } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

// Keep Chromium's persistent profile in the same Windows user-data location
// across app upgrades. Do not change this folder name in later releases,
// otherwise IndexedDB/localStorage (including imported MP3 blobs) may appear missing.
const stableUserDataPath = path.join(app.getPath('appData'), 'wave-music-player');
app.setPath('userData', stableUserDataPath);

let updateDialogShown = false;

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

function setupAutoUpdates() {
  // Updates are only checked in the installed/packaged application, never in development.
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-downloaded', async (info) => {
    if (updateDialogShown) return;
    updateDialogShown = true;

    const result = await dialog.showMessageBox({
      type: 'info',
      title: 'WAVE-Update bereit',
      message: `WAVE-Version ${info.version} wurde heruntergeladen.`,
      detail: 'Das Update wird beim Neustart installiert. Möchtest du WAVE jetzt neu starten?',
      buttons: ['Jetzt neu starten', 'Später'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });

    if (result.response === 0) {
      autoUpdater.quitAndInstall();
    } else {
      updateDialogShown = false;
    }
  });

  autoUpdater.on('error', (error) => {
    // Update errors must not prevent the music player from starting.
    console.error('WAVE updater:', error);
  });

  // Give the main window time to open before checking GitHub Releases.
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error('WAVE update check failed:', error);
    });
  }, 5000);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  setupAutoUpdates();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
