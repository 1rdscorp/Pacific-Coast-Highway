// The only door between the game and the Windows program: lines for the wheel, and what the wheel answers. How the game is doing, for the log (diary.cjs). And whether its window fills the screen.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pchDesktop', {
  note: (line) => ipcRenderer.send('note', String(line)),
  window: {
    full: (on) => ipcRenderer.send('window', on ? 'full' : 'window'),
    quit: () => ipcRenderer.send('window', 'quit'),
    hear: (listener) => { ipcRenderer.on('full', (_, on) => listener(on)); ipcRenderer.send('window', 'tell'); },
  },
  wheel: {
    tell: (line) => ipcRenderer.send('wheel', String(line)),
    hear: (listener) => { ipcRenderer.on('wheel', (_, news) => listener(news)); },
  },
});
