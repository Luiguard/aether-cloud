const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage } = require('electron');
const path = require('path');

const db = require('./database');
const tunnel = require('./tunnel');
const { createServer } = require('./server');

const PORT = 8400;
let mainWindow = null;
let tray = null;
let httpServer = null;
let backupInterval = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Aether Cloud',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    autoHideMenuBar: true,
    show: false,
  });

  mainWindow.loadURL(`http://localhost:${PORT}`);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const iconSize = 16;
  let icon;
  try {
    const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
    const fs = require('fs');
    if (fs.existsSync(iconPath)) {
      icon = nativeImage.createFromPath(iconPath).resize({ width: iconSize, height: iconSize });
    } else {
      icon = nativeImage.createEmpty();
    }
  } catch (e) {
    icon = nativeImage.createEmpty();
  }

  tray = new Tray(icon);
  tray.setToolTip('Aether Cloud');

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Aether Cloud öffnen', click: () => { mainWindow.show(); mainWindow.focus(); } },
    { type: 'separator' },
    { label: 'Quick-Tunnel starten', click: async () => { await tunnel.startQuickTunnel(PORT); } },
    { label: 'Tunnel stoppen', click: () => { tunnel.stopTunnel(); } },
    { type: 'separator' },
    { label: 'Beenden', click: () => { app.isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(contextMenu);

  tray.on('click', () => { mainWindow.show(); mainWindow.focus(); });
}

function registerIpcHandlers() {
  ipcMain.handle('tunnel:status', () => tunnel.getStatus());
  ipcMain.handle('tunnel:login', () => tunnel.startLogin());
  ipcMain.handle('tunnel:quick', () => tunnel.startQuickTunnel(PORT));
  ipcMain.handle('tunnel:named', (_, domain) => tunnel.startNamedTunnel(PORT, domain, app.getPath('userData')));
  ipcMain.handle('tunnel:stop', () => { tunnel.stopTunnel(); return true; });
  ipcMain.handle('server:port', () => PORT);
  ipcMain.handle('open:external', (_, url) => shell.openExternal(url));
}

function startAutoBackup() {
  const userDataPath = app.getPath('userData');
  const backupDir = path.join(userDataPath, 'backups');

  const doBackup = () => {
    try {
      db.createBackup(backupDir);
      console.log('[Backup] Automatisches Backup erstellt.');
    } catch (err) {
      console.error('[Backup] Fehler:', err.message);
    }
  };

  doBackup();
  backupInterval = setInterval(doBackup, 6 * 60 * 60 * 1000);
}

app.whenReady().then(() => {
  const userDataPath = app.getPath('userData');
  db.init(userDataPath);
  db.getOrCreateMasterToken();
  httpServer = createServer(PORT, userDataPath, tunnel);
  registerIpcHandlers();
  createWindow();
  createTray();
  startAutoBackup();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // keep running in tray
  }
});

app.on('activate', () => {
  if (mainWindow) mainWindow.show();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (backupInterval) clearInterval(backupInterval);
  tunnel.cleanup();
  db.close();
  if (httpServer) httpServer.close();
});
