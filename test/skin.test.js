const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { unzipSkin, skinIni, skinText, skinVisColors, letters } = require('../renderer/skin');

const dir = path.join(__dirname, '../skins');
for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.wsz'))) test(`${name} has every sheet Sonamp draws`, async () => {
  const b = fs.readFileSync(path.join(dir, name)), f = await unzipSkin(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (const k of ['main', 'titlebar', 'playpaus', 'monoster', 'volume', 'balance', 'posbar', 'shufrep', 'cbuttons', 'eqmain', 'pledit', 'text', 'numbers']) assert.ok(f[k + '.bmp'], k);
  assert.ok(skinVisColors(skinText(f['viscolor.txt'])).length >= 24);
  assert.match(skinIni(skinText(f['pledit.txt'])).normal, /^#/);
});
test('not a ZIP', () => assert.rejects(unzipSkin(new ArrayBuffer(100)), /ZIP/));
test('skin letters', () => {
  assert.deepEqual(letters('B2'), [[5, 0], [10, 6]]);
  assert.deepEqual(letters('é'), letters('e'));
  assert.equal(letters('Кино'), null);
});
