// Clicks through the real window with two pretend speakers: npm run ui-check
const { app, BrowserWindow, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const data = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sonamp-data-'));
app.setPath('userData', data);
app.on('quit', () => fs.rmSync(data, { recursive: true, force: true }));
const { Controller } = require('../sonos/controller');
const { fakeSonos } = require('../test/fake-sonos');
const wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
app.on('web-contents-created', (_, wc) => wc.on('console-message', e => { if (e.level === 'error') { bad++; console.log(e.message); } }));
(async () => {
  const home = await fakeSonos({ queue: 40 });
  const start = Controller.prototype.start;
  Controller.prototype.start = function () { this.find = async () => [home.rooms[0].base]; start.call(this, { room: 'Kitchen', hosts: [] }); };
  let asked = 0; dialog.showMessageBox = async () => { asked++; return { response: 0 }; };
  require('../main.js');
  await app.whenReady(); await wait(3000);
  const wc = BrowserWindow.getAllWindows()[0].webContents, js = s => wc.executeJavaScript(s);
  const at = (sel, fx = .5, fy = .5) => js(`(r => ({ x: Math.round(r.x + r.width * ${fx}), y: Math.round(r.y + r.height * ${fy}) }))($(${JSON.stringify(sel)}).getBoundingClientRect())`);
  const mouse = (type, p, clickCount = 1) => wc.sendInputEvent({ type, ...p, button: 'left', clickCount });
  const click = async (sel, n = 1, fx, fy) => { const p = await at(sel, fx, fy); for (let i = 1; i <= n; i++) { mouse('mouseDown', p, i); mouse('mouseUp', p, i); } await wait(350); };
  const drag = async (sel, a, b) => { const p = await at(sel, ...a), q = await at(sel, ...b); mouse('mouseDown', p); wc.sendInputEvent({ type: 'mouseMove', ...q, button: 'left', modifiers: ['leftButtonDown'] }); await wait(50); mouse('mouseUp', q); await wait(400); };
  const check = async (name, fn) => { home.calls.length = 0; try { await fn(); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 6).join(' ')); } };
  const last = a => home.did(a).at(-1)?.args;

  for (const [b, a] of [['#play', 'Play'], ['#stop', 'Stop'], ['#next', 'Next'], ['#prev', 'Previous']]) await check(b, async () => { await click(b); assert.equal(home.did(a).length, 1); });
  await check('playlist mini buttons', async () => { await click('#pl-mini i:nth-child(5)'); assert.equal(home.did('Next').length, 1); });
  await check('volume drag', async () => { await drag('#volume', [.3, .5], [.99, .5]); assert.equal(last('SetGroupVolume').DesiredVolume, '100'); });
  await check('seek drag seeks once', async () => { home.state.transport = 'PLAYING'; await wait(1200); home.calls.length = 0; await drag('#pos', [.1, .5], [.5, .5]); assert.equal(home.did('Seek').length, 1); assert.match(last('Seek').Target, /^00:01:(39|40|41)$/); });
  await check('room slider', async () => { await drag('.band:nth-child(3)', [.5, .5], [.5, .99]); assert.equal(last('SetVolume').DesiredVolume, '0'); assert.equal(home.did('SetVolume').at(-1).room, 'Den & Bar'); });
  await check('bass slider', async () => { await drag('.band:nth-last-child(2)', [.5, .5], [.5, .01]); assert.equal(last('SetBass').DesiredBass, '10'); });
  await check('mute and loudness', async () => { await click('#eq-on'); await click('#eq-auto'); assert.equal(last('SetGroupMute').DesiredMute, '1'); assert.equal(last('SetLoudness').DesiredLoudness, '0'); });
  await check('shuffle, repeat', async () => { await click('#shuffle'); await wait(500); await click('#repeat'); assert.equal(home.state.mode, 'SHUFFLE'); });
  await check('double-click plays from the queue', async () => { await js('$("#queue").scrollTop = 0'); await wait(100); await click('#queue .row:nth-child(3)', 2); assert.ok(home.did('Seek').some(c => c.args.Target === '3')); });
  await check('Delete removes the selected song', async () => { await click('#queue .row:nth-child(2)'); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Delete' }); await wait(400); assert.equal(last('RemoveTrackFromQueue').ObjectID, 'Q:0/2'); });
  await check('clearing asks first; Cancel leaves the queue', async () => { await js('DOES.clear()'); await wait(200); assert.equal(asked, 1); assert.equal(home.did('RemoveAllTracksFromQueue').length, 0); });
  await check('number keys pick a room', async () => { wc.sendInputEvent({ type: 'keyDown', keyCode: '1' }); await wait(600); assert.equal(await js('st.rooms.find(r => r.uuid === st.active).name'), 'Den & Bar'); });
  await check('library opens, EQ shades and closes', async () => {
    const size = () => js('[innerWidth, innerHeight].join()'); assert.equal(await size(), '550,928');
    await click('#eject'); assert.equal(await size(), '1100,928'); await click('#eject');
    await click('#eq .shader'); assert.equal(await size(), '550,724'); await click('#t-eq'); assert.equal(await size(), '550,696');
  });
  await check('no unexpected message', async () => assert.equal(await js('st.error'), ''));
  home.close(); app.exit(bad ? 1 : 0);
})().catch(e => { console.log(e); app.exit(1); });
