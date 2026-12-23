// Starts the real app without a screen, looks at the real speakers (never changes them), saves pictures.
//   npm run smoke -- /some/folder
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const out = process.argv.find((a, i) => i > 1 && path.isAbsolute(a) && !a.endsWith('.js')) || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sonamp-'));
const data = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sonamp-data-'));
app.setPath('userData', data);
app.on('quit', () => fs.rmSync(data, { recursive: true, force: true }));
const { Controller } = require('../sonos/controller');
const real = Controller.prototype.do;
Controller.prototype.do = function (name, ...a) {
  if (!['room', 'browse', 'search'].includes(name)) throw new Error(`smoke test tried to ${name}`);
  return real.call(this, name, ...a);
};
require('../main.js');
let bad = 0;
app.on('web-contents-created', (_, wc) => wc.on('console-message', e => { if (e.level === 'error' || e.level === 'warning') { bad++; console.log(e.level, e.message, `${e.sourceId}:${e.lineNumber}`); } }));
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    await wait(200);
    const win = BrowserWindow.getAllWindows()[0], js = s => win.webContents.executeJavaScript(s);
    await wait(4000);
    const shot = async n => { await wait(400); fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    await js('document.body.classList.add("focus")');
    console.log(await js('JSON.stringify({ rooms: st.rooms.length, error: st.error, title: now()?.title, queue: queue.items.length, rows: document.querySelectorAll("#queue .row").length, size: [innerWidth, innerHeight] })'));
    await shot('1-player');
    await js('toggle("lib"); items.pick(4); openItem(4)'); await wait(1500);
    console.log('library:', await js('$("#lib-path").textContent + " | " + $("#lib-note").textContent + " | " + JSON.stringify([innerWidth, innerHeight])'));
    await shot('2-library');
    await js('useSkin("Classic Amber.wsz")'); await shot('3-amber');
    await js('$("#queue").scrollTop = 1e9'); await wait(1500);
    console.log('end of the queue:', await js('[...document.querySelectorAll("#queue .row")].at(-1)?.textContent'));
  } catch (e) { bad++; console.log(e); }
  console.log('pictures in', out);
  app.exit(bad ? 1 : 0);
});
