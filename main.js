// The window, the settings, the skins folder, and the line between the page and the speakers.
const { app, BrowserWindow, Menu, dialog, ipcMain, screen, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { Controller } = require('./sonos/controller');

const BUILTIN = path.join(__dirname, 'skins');
const userSkins = () => path.join(app.getPath('userData'), 'skins');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const isSkin = n => typeof n === 'string' && /\.(wsz|zip)$/i.test(n) && path.basename(n) === n;

const settings = { room: '', hosts: [], skin: 'Classic.wsz', scale: 2, onTop: false, remaining: false, vis: true, eq: true, pl: true, lib: false, plHeight: 232, x: null, y: null };
let win = null, saveTimer = 0;
const sonos = new Controller();

function loadSettings() {
  try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))); } catch {}
  const at = process.argv.indexOf('--host');   // sonamp --host 192.168.1.20: when discovery is blocked
  if (at > 0 && process.argv[at + 1]) settings.hosts = [`http://${process.argv[at + 1]}:1400`];
}
function writeSettings() {
  clearTimeout(saveTimer); saveTimer = 0;
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error('settings:', e.message); }
}
const saveSoon = () => { saveTimer ||= setTimeout(writeSettings, 500); };
const send = (...a) => { if (win && !win.isDestroyed()) win.webContents.send(...a); };

function createWindow() {
  const { x, y } = settings;
  const seen = Number.isFinite(x) && Number.isFinite(y) && screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && y >= a.y && x < a.x + a.width - 50 && y < a.y + a.height - 50);
  win = new BrowserWindow({
    width: 550, height: 232, ...(seen ? { x, y } : {}), useContentSize: true,
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    resizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: settings.onTop, title: 'Sonamp', icon: path.join(__dirname, 'icons/sonamp-256.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('move', () => { [settings.x, settings.y] = win.getPosition(); saveSoon(); });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'renderer/index.html'));
}

const listSkins = () => {
  const names = dir => { try { return fs.readdirSync(dir).filter(isSkin); } catch { return []; } };
  return [...new Set([...names(BUILTIN), ...names(userSkins())])].sort((a, b) => a.localeCompare(b));
};
const HANDLERS = {
  settings: () => ({ ...settings }),
  set(changes) {
    for (const [k, v] of Object.entries(changes)) if (Object.hasOwn(settings, k) && k !== 'hosts') settings[k] = v;
    if ('onTop' in changes) win.setAlwaysOnTop(!!changes.onTop);
    saveSoon();
  },
  sonos: async (name, ...args) => {
    try {
      const value = await sonos.do(name, ...args);
      if (name === 'room') { settings.room = sonos.wanted; saveSoon(); }
      return { value: name === 'browse' || name === 'search' ? value : null };
    } catch (e) { return { error: e.message }; }
  },
  ready() { sonos.publish(); send('queue', { total: sonos.queue.total }); send('queue', { start: 0, items: slim(sonos.queue.items) }); },
  look: i => { sonos.look = Number(i) || 0; },
  size(w, h) { win.setResizable(true); win.setContentSize(Math.round(w), Math.round(h)); win.setResizable(false); },
  minimize: () => win.minimize(),
  close: () => win.close(),
  confirm: async (message, button) => (await dialog.showMessageBox(win, { type: 'question', title: 'Sonamp', message, buttons: ['Cancel', button], defaultId: 0, cancelId: 0 })).response === 1,
  skins: listSkins,
  skin(name) {
    if (!isSkin(name)) throw new Error('Not a skin');
    const own = path.join(userSkins(), name);
    return fs.readFileSync(fs.existsSync(own) ? own : path.join(BUILTIN, name));
  },
  addSkin(name, bytes) {
    if (!isSkin(name)) throw new Error('Not a skin (.wsz)');
    if (bytes.byteLength > 20e6) throw new Error('That skin is too big');
    fs.mkdirSync(userSkins(), { recursive: true });
    fs.writeFileSync(path.join(userSkins(), name), Buffer.from(bytes));
  },
  skinsFolder() { fs.mkdirSync(userSkins(), { recursive: true }); shell.openPath(userSkins()); },
};
// items: { id, label, checked, disabled, items }, or null for a line. Resolves with the id picked, or null
// (the click can arrive after the closing)
HANDLERS.menu = items => new Promise(resolve => {
  const build = list => list.map(it => it === null ? { type: 'separator' } : {
    label: String(it.label).replace(/&/g, '&&'), enabled: !it.disabled,
    ...(it.items ? { submenu: build(it.items) } : { type: it.checked === undefined ? 'normal' : 'checkbox', checked: !!it.checked, click: () => resolve(it.id) }),
  });
  Menu.buildFromTemplate(build(items)).popup({ window: win, callback: () => setTimeout(resolve, 100, null) });
});
const slim = items => Array.from(items, it => it && { title: it.title, artist: it.artist, duration: it.duration });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    loadSettings();
    for (const [name, fn] of Object.entries(HANDLERS)) ipcMain.handle(name, (e, ...a) => fn(...a));
    sonos.on('state', s => { send('state', s); if (sonos.hosts.length && String(sonos.hosts) !== String(settings.hosts)) { settings.hosts = sonos.hosts; saveSoon(); } });
    sonos.on('queue', q => send('queue', q.items ? { start: q.start, items: slim(q.items) } : q));
    createWindow();
    sonos.start(settings);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { sonos.stop(); if (saveTimer) writeSettings(); });
}
