// The only door between the game and the Windows program: lines for the wheel, and what the wheel answers.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pchDesktop', {
  wheel: {
    tell: (line) => ipcRenderer.send('wheel', String(line)),
    hear: (listener) => { ipcRenderer.on('wheel', (_, news) => listener(news)); },
  },
});
