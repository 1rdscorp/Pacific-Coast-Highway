// The only door between the game and the Windows program: lines for the wheel, and what the wheel answers. And how the game is doing, for the log (diary.cjs).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pchDesktop', {
  note: (line) => ipcRenderer.send('note', String(line)),
  wheel: {
    tell: (line) => ipcRenderer.send('wheel', String(line)),
    hear: (listener) => { ipcRenderer.on('wheel', (_, news) => listener(news)); },
  },
});
