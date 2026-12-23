// Classic Winamp 2 skins (.wsz): a ZIP of BMP sheets and a few text files.
// The ZIP reader, colour files and picture loading come from Soranix's skin.js
// (MIT, (c) 2026 mixooo and Soranix contributors; see LICENSE.soranix), trimmed to what Sonamp draws.

async function unzipSkin(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = {};
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a ZIP file');
  let p = v.getUint32(e + 16, true);
  const n = v.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extra + comment;
    if (name.endsWith('/')) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = u8.subarray(start, start + size);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else continue;
    files[name.split('/').pop().toLowerCase()] = data;
  }
  return files;
}
const skinText = b => b ? new TextDecoder('latin1').decode(b) : '';
function skinIni(t) {   // pledit.txt: Normal=#00FF00
  const o = {};
  for (const l of t.split(/\r?\n/)) { const m = /^\s*([A-Za-z]+)\s*=\s*(#?[0-9a-fA-F]{6})/.exec(l); if (m) o[m[1].toLowerCase()] = '#' + m[2].replace('#', ''); }
  return o;
}
const skinVisColors = t => t.split(/\r?\n/).map(l => (/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(l) || []).slice(1).map(Number)).filter(c => c.length === 3).map(([r, g, b]) => `rgb(${r},${g},${b})`);

const SKIN = { img: {}, urls: [], colors: {}, vis: [] };

async function loadSkin(bytes) {
  const files = await unzipSkin(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  if (!files['main.bmp']) throw new Error('not a classic Winamp 2 skin (no main.bmp)');
  const img = {}, urls = {};
  for (const [n, b] of Object.entries(files)) {
    if (!/\.(bmp|png)$/.test(n)) continue;
    const blob = new Blob([b], { type: n.endsWith('.png') ? 'image/png' : 'image/bmp' }), key = n.slice(0, -4);
    try { img[key] = await createImageBitmap(blob); urls[key] = URL.createObjectURL(blob); } catch {}
  }
  if (!img.main) throw new Error('its main.bmp can\'t be read');
  SKIN.urls.forEach(u => URL.revokeObjectURL(u));
  const pl = skinIni(skinText(files['pledit.txt']));
  Object.assign(SKIN, {
    img, urls: Object.values(urls), vis: skinVisColors(skinText(files['viscolor.txt'])),
    colors: { normal: pl.normal || '#00ff00', current: pl.current || '#ffffff', bg: pl.normalbg || '#000000', sel: pl.selectedbg || '#0000c6' },
  });
  const root = document.documentElement.style;
  for (const k of [...root]) if (k.startsWith('--i-')) root.removeProperty(k);
  for (const [k, u] of Object.entries(urls)) root.setProperty('--i-' + k, `url(${u})`);
  for (const [k, c] of Object.entries(SKIN.colors)) root.setProperty('--c-' + k, c);
  // the playlist's frame repeats, and CSS can't repeat a part of a sheet: cut those out
  const cut = (name, x, y, w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    if (img.pledit) c.getContext('2d').drawImage(img.pledit, x, y, w, h, 0, 0, w, h);
    root.setProperty('--i-' + name, `url(${c.toDataURL()})`);
  };
  for (const [s, y] of [['', 0], ['-off', 21]]) { cut('tl' + s, 0, y, 25, 20); cut('logo' + s, 26, y, 100, 20); cut('top' + s, 127, y, 25, 20); cut('tr' + s, 153, y, 25, 20); }
  cut('l', 0, 42, 12, 29); cut('r', 31, 42, 20, 29); cut('bl', 0, 72, 125, 38); cut('br', 126, 72, 150, 38); cut('b', 179, 0, 25, 38);
  cut('bl0', 0, 72, 11, 38); cut('br0', 256, 72, 20, 38);
}

/* ---- the skin's 5x6 letters (text.bmp) */
const GLYPHS = ['abcdefghijklmnopqrstuvwxyz"@', '0123456789\u2026.:()-\'!_+\\/[]^&%,=$#', '\u00e5\u00f6\u00e4?*'];
function glyph(ch) {
  for (let y = 0; y < GLYPHS.length; y++) { const x = GLYPHS[y].indexOf(ch); if (x >= 0) return [x * 5, y * 6]; }
  return ch === ' ' ? [150, 0] : null;
}
function letters(s) {   // -> glyphs, or null when the skin can't write it (Cyrillic, Japanese...)
  const plain = s.toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014~]/g, '-').replace(/;/g, ',').replace(/[{<]/g, '(').replace(/[}>]/g, ')');
  const out = [];
  for (const ch of plain) {
    const g = glyph(ch) || glyph(ch.normalize('NFD')[0]);
    if (!g) { if (/[\p{L}\p{N}]/u.test(ch)) return null; out.push(glyph(' ')); } else out.push(g);
  }
  return out;
}
// a strip with the whole text on it, to draw from
function textStrip(s) {
  const c = document.createElement('canvas'), g = letters(s);
  c.height = 6;
  if (g && SKIN.img.text) {
    c.width = Math.max(1, g.length * 5);
    const d = c.getContext('2d');
    g.forEach(([x, y], i) => d.drawImage(SKIN.img.text, x, y, 5, 6, i * 5, 0, 5, 6));
  } else {
    const font = '7px sans-serif'; let d = c.getContext('2d'); d.font = font;
    c.width = Math.max(1, Math.ceil(d.measureText(s).width)); d = c.getContext('2d');
    d.font = font; d.fillStyle = SKIN.colors.normal; d.textBaseline = 'middle'; d.fillText(s, 0, 3.5);
  }
  return c;
}
if (typeof module !== 'undefined') module.exports = { unzipSkin, skinIni, skinVisColors, skinText, letters };
