const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zaraDesktop', {
  isElectron: true,
  toggleOverDisplay: () => ipcRenderer.invoke('zara:over-display-toggle'),
  setOverDisplayVisible: (visible) => ipcRenderer.invoke('zara:over-display-set', Boolean(visible)),
  isOverDisplayOpen: () => ipcRenderer.invoke('zara:over-display-status'),
  openMainWindow: () => ipcRenderer.send('zara:open-main'),
  moveOverDisplayBy: (dx, dy) => ipcRenderer.send('zara:overlay-drag-by', Number(dx) || 0, Number(dy) || 0),
  onOverDisplayChanged: (callback) => {
    const handler = (_event, isOpen) => callback(Boolean(isOpen));
    ipcRenderer.on('zara:over-display-changed', handler);
    return () => ipcRenderer.removeListener('zara:over-display-changed', handler);
  },
  getVoiceHotkey: () => ipcRenderer.invoke('zara:get-hotkey'),
  setVoiceHotkey: (accelerator) => ipcRenderer.invoke('zara:set-hotkey', String(accelerator || '')),
  onGlobalHotkey: (callback) => {
    const handler = (_event, accelerator) => callback(String(accelerator || ''));
    ipcRenderer.on('zara:global-hotkey', handler);
    return () => ipcRenderer.removeListener('zara:global-hotkey', handler);
  },
  onEmergencyStop: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('zara:emergency-stop', handler);
    return () => ipcRenderer.removeListener('zara:emergency-stop', handler);
  },
});
