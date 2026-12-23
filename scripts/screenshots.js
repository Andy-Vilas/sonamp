// The pictures in docs/images, from a made-up household (no real rooms or music): npm run screenshots
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const data = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sonamp-data-'));
app.setPath('userData', data);
app.on('quit', () => fs.rmSync(data, { recursive: true, force: true }));
const { Controller } = require('../sonos/controller');
const { fakeSonos } = require('../test/fake-sonos');
const wait = ms => new Promise(r => setTimeout(r, ms));
const songs = [['Night Bus Home', 'The Paper Lanterns', '3:42'], ['Copper Wire', 'Static Harbour', '4:05'], ['Slow Tide', 'Mira Vale', '5:11'], ['Analog Summer', 'The Paper Lanterns', '3:28'], ['Tin Roof Rain', 'Oak & Ember', '2:57'],
  ['Satellite Garden', 'Nova Arcade', '4:33'], ['Half Past Blue', 'Mira Vale', '3:49'], ['Overpass', 'Static Harbour', '3:16'], ['Paper Moons', 'Oak & Ember', '4:20'], ['Low Battery', 'Nova Arcade', '2:48'],
  ['Harbour Lights', 'Static Harbour', '3:55'], ['Greenhouse', 'Mira Vale', '4:12'], ['Old Cassette', 'The Paper Lanterns', '3:07'], ['Pixel Rain', 'Nova Arcade', '3:36'], ['Last Orders', 'Oak & Ember', '5:02']];
const albums = [['Analog Summer', 'The Paper Lanterns'], ['Arcade Nights', 'Nova Arcade'], ['Embers', 'Oak & Ember'], ['Greenhouse', 'Mira Vale'], ['Harbour Lights', 'Static Harbour'], ['Low Battery', 'Nova Arcade'], ['Overpass', 'Static Harbour'],
  ['Paper Moons', 'Oak & Ember'], ['Slow Tide', 'Mira Vale'], ['Tin Roof Sessions', 'Oak & Ember'], ['Wires & Waves', 'Static Harbour']];
(async () => {
  const home = await fakeSonos({ names: ['Bedroom', 'Garden', 'Kitchen', 'Living Room', 'Office'], volumes: [18, 55, 40, 62, 30], songs, library: { 'A:ALBUM': albums } });
  Object.assign(home.state, { transport: 'PLAYING', track: 4, volume: 51 });
  home.rooms[2].lead = home.rooms[3].uuid;   // Kitchen plays with the Living Room
  const start = Controller.prototype.start;
  Controller.prototype.start = function () { this.find = async () => [home.rooms[0].base]; start.call(this, { room: 'Living Room', hosts: [] }); };
  require('../main.js');
  await app.whenReady(); await wait(3500);
  const wc = BrowserWindow.getAllWindows()[0].webContents, js = s => wc.executeJavaScript(s);
  const shot = async n => { await js('document.body.classList.add("focus"); say("", 0); marq.x = 0; marq.hold = 1e9'); await wait(500); fs.writeFileSync(path.join(__dirname, '../docs/images', n + '.png'), (await wc.capturePage()).toPNG()); };
  await shot('player');
  await js('toggle("lib"); openItem(ROOT.findIndex(r => r.id === "A:ALBUM"))'); await wait(800); await shot('library');
  await js('toggle("lib"); toggle("pl"); toggle("eq")'); await wait(300);
  for (const s of ['Amber', 'Cherry', 'Emerald']) { await js(`useSkin("Classic ${s}.wsz")`); await shot('skin-' + s.toLowerCase()); }
  home.close(); app.exit(0);
})().catch(e => { console.log(e); app.exit(1); });
