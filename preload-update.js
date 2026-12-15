const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('waveUpdate', {
  onState(callback) {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('wave-update-state', (_event, state) => callback(state));
  },
  install() {
    ipcRenderer.send('wave-update-install');
  },
  close() {
    ipcRenderer.send('wave-update-close');
  }
});
