const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const { check, install, newer } = require('../updater');

test('versions compare as numbers', () => {
  assert.ok(newer('0.1.10', '0.1.9')); assert.ok(newer('v1.0.0', '0.9.9'));
  assert.ok(!newer('0.1.2', '0.1.2')); assert.ok(!newer('0.1.1', '0.1.2')); assert.ok(!newer('nonsense', '0.1.2'));
});
test('finds, checks and installs a release; a damaged one changes nothing', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sonamp-test-')), was = process.env.XDG_DATA_HOME; process.env.XDG_DATA_HOME = home;
  const name = 'sonamp-0.2.0-linux-x64', src = path.join(home, 'src', name); fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'install.sh'), 'mkdir -p "$XDG_DATA_HOME/sonamp-app" && echo new > "$XDG_DATA_HOME/sonamp-app/sonamp"');
  const tar = execFileSync('tar', ['czf', '-', '-C', path.dirname(src), name]);
  let digest = 'sha256:' + crypto.createHash('sha256').update(tar).digest('hex'), base;
  const s = http.createServer((q, r) => (q.url === '/file' ? r.end(tar) : r.end(JSON.stringify({ tag_name: 'v0.2.0', assets: [{ name: `${name}.tar.gz`, digest, size: tar.length, browser_download_url: `${base}/file` }] }))));
  await new Promise(r => s.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${s.address().port}`;
  t.after(() => { s.closeAllConnections(); s.close(); fs.rmSync(home, { recursive: true, force: true }); if (was === undefined) delete process.env.XDG_DATA_HOME; else process.env.XDG_DATA_HOME = was; });
  const dir = path.join(home, 'sonamp-app');
  assert.equal(await check('0.2.0', base), null);
  const good = await check('0.1.3', base); assert.equal(good.version, '0.2.0');
  await assert.rejects(install({ ...good, sha256: '0'.repeat(64) }), /damaged/); assert.ok(!fs.existsSync(dir));
  let p = 0; const r = await install(good, x => { p = x; });
  assert.equal(p, 1); assert.equal(r.sandboxLost, false); assert.equal(fs.readFileSync(r.program, 'utf8'), 'new\n');
  assert.deepEqual(fs.readdirSync(home).filter(f => f.startsWith('sonamp-update')), []);
  digest = null; assert.equal(await check('0.1.3', base), null);
});
