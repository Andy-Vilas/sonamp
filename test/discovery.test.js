const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { scan, neighbours } = require('../sonos/discovery');

test('looks around our own address, not at VPNs or this computer', () => {
  const net = (address, cidr, internal = false) => ({ family: 'IPv4', address, cidr: `${address}/${cidr}`, internal });
  const a = neighbours([net('127.0.0.1', 8, true), net('100.64.0.9', 32), net('10.0.0.22', 24)]);
  assert.equal(a.length, 253); assert.ok(a.includes('10.0.0.70')); assert.ok(!a.includes('10.0.0.22'));
});
test('the scan only reports Sonos speakers', async t => {
  let body = '<deviceType>urn:schemas-upnp-org:device:ZonePlayer:1</deviceType>';
  const s = http.createServer((q, r) => r.end(body)); await new Promise(r => s.listen(0, '127.0.0.1', r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  const port = s.address().port;
  assert.deepEqual(await scan(['127.0.0.2', '127.0.0.1'], { port }), [`http://127.0.0.1:${port}`]);
  body = 'a printer'; assert.deepEqual(await scan(['127.0.0.1'], { port }), []);
});
