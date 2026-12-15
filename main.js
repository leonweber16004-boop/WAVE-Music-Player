const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

const stableUserDataPath = path.join(app.getPath('appData'), 'wave-music-player');
app.setPath('userData', stableUserDataPath);

let mainWindow = null;
let updateWindow = null;
let updateDownloaded = false;
let updateDeferred = false;

function createWindow() {
  mainWindow = new BrowserWindow({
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
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

function releaseNotesText(notes) {
  if (!notes) return 'Ein neues WAVE-Update mit Verbesserungen ist verfügbar.';
  if (typeof notes === 'string') return notes;
  if (Array.isArray(notes)) {
    return notes.map(item => typeof item === 'string' ? item : (item.note || '')).filter(Boolean).join('\n\n');
  }
  return String(notes.note || notes);
}

function sendUpdateState(state) {
  if (updateWindow && !updateWindow.isDestroyed() && updateWindow.webContents) {
    updateWindow.webContents.send('wave-update-state', state);
  }
}

function createUpdateWindow(info) {
  if (updateWindow && !updateWindow.isDestroyed()) {
    updateWindow.focus();
    return;
  }

  updateWindow = new BrowserWindow({
    width: 560,
    height: 650,
    minWidth: 500,
    minHeight: 600,
    resizable: true,
    autoHideMenuBar: true,
    show: false,
    title: 'WAVE Update-Center',
    backgroundColor: '#0b0d12',
    parent: mainWindow || undefined,
    modal: Boolean(mainWindow),
    webPreferences: {
      preload: path.join(__dirname, 'preload-update.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  updateWindow.loadFile(path.join(__dirname, 'update.html'));
  updateWindow.once('ready-to-show', () => {
    if (updateWindow && !updateWindow.isDestroyed()) {
      updateWindow.show();
      sendUpdateState({
        status: updateDownloaded ? 'downloaded' : 'downloading',
        version: info.version,
        notes: releaseNotesText(info.releaseNotes),
        percent: 0
      });
    }
  });
  updateWindow.on('closed', () => { updateWindow = null; });
}

ipcMain.on('wave-update-install', () => {
  if (updateDownloaded) autoUpdater.quitAndInstall();
});
ipcMain.on('wave-update-close', () => {
  updateDeferred = true;
  if (updateDownloaded) autoUpdater.autoInstallOnAppQuit = true;
  if (updateWindow && !updateWindow.isDestroyed()) updateWindow.close();
});

function setupAutoUpdates() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on('checking-for-update', () => {
    console.log('WAVE: Suche nach Updates …');
  });

  autoUpdater.on('update-available', (info) => {
    createUpdateWindow(info);
    sendUpdateState({
      status: 'downloading',
      version: info.version,
      notes: releaseNotesText(info.releaseNotes),
      percent: 0
    });
    autoUpdater.downloadUpdate().catch(error => {
      console.error('WAVE update download failed:', error);
      sendUpdateState({ status: 'error', message: error.message || 'Download fehlgeschlagen.' });
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    sendUpdateState({
      status: 'downloading',
      percent: Math.max(0, Math.min(100, Math.round(progress.percent || 0))),
      transferred: progress.transferred || 0,
      total: progress.total || 0,
      bytesPerSecond: progress.bytesPerSecond || 0
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    updateDownloaded = true;
    if (updateDeferred || !updateWindow || updateWindow.isDestroyed()) {
      autoUpdater.autoInstallOnAppQuit = true;
    }
    sendUpdateState({
      status: 'downloaded',
      version: info.version,
      percent: 100,
      notes: releaseNotesText(info.releaseNotes)
    });
  });

  autoUpdater.on('update-not-available', () => {
    console.log('WAVE: Keine Updates verfügbar.');
  });

  autoUpdater.on('error', (error) => {
    console.error('WAVE updater:', error);
    sendUpdateState({ status: 'error', message: error.message || 'Unbekannter Update-Fehler.' });
  });

  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(error => {
      console.error('WAVE update check failed:', error);
      sendUpdateState({ status: 'error', message: error.message || 'Update-Prüfung fehlgeschlagen.' });
    });
  }, 4000);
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
