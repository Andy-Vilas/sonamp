// Finds speakers: asks with SSDP, and if nothing answers (firewalls often drop the replies) knocks on
// every address of the local network. Any one speaker is enough: it knows all the others.
const dgram = require('dgram');
const os = require('os');

const TARGET = 'urn:schemas-upnp-org:device:ZonePlayer:1';
const QUERY = Buffer.from(['M-SEARCH * HTTP/1.1', 'HOST: 239.255.255.250:1900', 'MAN: "ssdp:discover"', 'MX: 1', `ST: ${TARGET}`, '', ''].join('\r\n'));

// Resolves with the base URL of each speaker that answered, as soon as `quiet` ms pass after the first answer.
function ssdp({ timeout = 3000, quiet = 400 } = {}) {
  return new Promise(resolve => {
    const found = new Set(), socks = [];
    let done = false, soon;
    const finish = () => {
      if (done) return;
      done = true; clearTimeout(limit); clearTimeout(soon); clearInterval(again);
      for (const s of socks) try { s.close(); } catch {}
      resolve([...found]);
    };
    const limit = setTimeout(finish, timeout);
    // one socket per network, or the question may leave through a VPN or Docker bridge
    const addrs = Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address);
    const ask = () => {
      for (const s of socks) for (const to of ['239.255.255.250', '255.255.255.255']) try { s.send(QUERY, 1900, to, () => {}); } catch {}
    };
    const again = setInterval(ask, 800);
    for (const address of addrs) {
      const s = dgram.createSocket('udp4');
      s.on('error', () => {});
      s.on('message', (msg, from) => {
        const t = msg.toString();
        const loc = /^location:\s*(http:\/\/([\d.]+):\d+)\//im.exec(t);
        if (!t.includes('ZonePlayer') || !loc || loc[2] !== from.address) return;
        found.add(loc[1]);
        soon ||= setTimeout(finish, quiet);
      });
      s.bind(0, address, () => {
        if (done) return;
        try { s.setBroadcast(true); s.setMulticastInterface(address); s.setMulticastTTL(4); } catch {}
        socks.push(s); ask();
      });
    }
  });
}

// Each network's addresses, at most the 256 around our own
function neighbours(nets = Object.values(os.networkInterfaces()).flat()) {
  const out = new Set();
  for (const n of nets) {
    if (n.family !== 'IPv4' || n.internal || n.address.startsWith('169.254.') || Number(n.cidr?.split('/')[1]) > 30) continue;   // (/32: a VPN)
    const [a, b, c, own] = n.address.split('.').map(Number);
    for (let d = 1; d < 255; d++) if (d !== own) out.add(`${a}.${b}.${c}.${d}`);
  }
  return [...out];
}
async function scan(addresses = neighbours(), { port = 1400, timeout = 1000, atOnce = 64 } = {}) {
  const found = [], todo = [...addresses];
  const worker = async () => {
    for (let ip; (ip = todo.shift());) try {
      const base = `http://${ip}:${port}`, r = await fetch(`${base}/xml/device_description.xml`, { signal: AbortSignal.timeout(timeout) });
      if (r.ok && /schemas-upnp-org:device:ZonePlayer/.test(await r.text())) found.push(base);
    } catch {}
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return found;
}
let scanned = -Infinity;
async function discover() {
  const found = await ssdp();
  if (found.length || Date.now() - scanned < 30000) return found;   // (not over and over while there are none)
  const r = await scan(); scanned = Date.now();
  return r;
}

module.exports = { discover, ssdp, scan, neighbours };
