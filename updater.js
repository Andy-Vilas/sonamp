// Updates from GitHub releases: finds a newer one, downloads and checks it, and runs its installer.
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const API = 'https://api.github.com/repos/Andy-Vilas/sonamp/releases/latest';
const PAGE = 'https://github.com/Andy-Vilas/sonamp/releases/latest';
const dataDir = () => process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share');
const installDir = () => path.join(dataDir(), 'sonamp-app');

const parts = v => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
function newer(a, b) {
  const x = parts(a), y = parts(b); if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
// -> { version, url, sha256, size }, or null when there is nothing newer
async function check(current, api = API) {
  const r = await fetch(api, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Sonamp' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const rel = await r.json(), version = String(rel.tag_name).replace(/^v/, '');
  if (!newer(version, current)) return null;
  const file = rel.assets?.find(a => a.name === `sonamp-${version}-linux-x64.tar.gz`), sha256 = /^sha256:([0-9a-f]{64})$/.exec(file?.digest)?.[1];
  if (!file || !sha256) return null;   // (published, but its file isn't there yet)
  return { version, url: file.browser_download_url, sha256, size: file.size };
}
const run = (cmd, args) => new Promise((res, rej) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
  p.stderr.on('data', d => { err += d; }); p.on('error', rej);
  p.on('close', code => (code ? rej(new Error(err.trim().split('\n').pop() || `${cmd} failed`)) : res()));
});
const setuid = dir => { try { const s = fs.statSync(path.join(dir, 'chrome-sandbox')); return s.uid === 0 && !!(s.mode & 0o4000); } catch { return false; } };

// Resolves with { program, sandboxLost }: what to start now, and whether Ubuntu's one-time sandbox step is needed again
async function install(update, progress = () => {}) {
  fs.mkdirSync(dataDir(), { recursive: true });
  const work = fs.mkdtempSync(path.join(dataDir(), 'sonamp-update-')), had = setuid(installDir());
  try {
    const r = await fetch(update.url, { headers: { 'User-Agent': 'Sonamp' } });
    if (!r.ok) throw new Error(`download failed (${r.status})`);
    const tar = path.join(work, 'new.tar.gz'), out = await fs.promises.open(tar, 'w'), hash = crypto.createHash('sha256'); let got = 0;
    try { for await (const chunk of r.body) { hash.update(chunk); await out.writeFile(chunk); got += chunk.length; progress(got / update.size); } } finally { await out.close(); }
    if (hash.digest('hex') !== update.sha256) throw new Error('the download is damaged; nothing was changed');
    await run('tar', ['xzf', tar, '-C', work]);
    await run('bash', [path.join(work, `sonamp-${update.version}-linux-x64`, 'install.sh')]);
    return { program: path.join(installDir(), 'sonamp'), sandboxLost: had && !setuid(installDir()) };
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
module.exports = { check, install, newer, installDir, PAGE };
