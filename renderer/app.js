const $ = s => document.querySelector(s);
let cfg = {}, st = { rooms: [], now: null, tone: null, error: '' }, seenAt = 0, note = '', noteUntil = 0;
const SCALE = () => cfg.scale || 1;
const now = () => st.now;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const say = (text, ms = 3000) => { note = text; noteUntil = Date.now() + ms; };
const save = changes => { Object.assign(cfg, changes); host.set(changes); };

// one question to the speakers; what goes wrong is told in the title line
async function ask(name, ...args) {
  const r = await host.sonos(name, ...args);
  if (r.error) { say(r.error, 4000); return null; }
  return r.value ?? true;
}

/* ---- sliders: while one is held it shows your hand, not the speaker */
const held = {};
function slider(el, key, { at, change, live = true, done = () => {} }) {
  let last = 0, timer = 0, value;
  const push = () => { timer = 0; last = Date.now(); change(value); };
  const move = e => {
    const r = el.getBoundingClientRect();
    value = held[key] = at((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (live && !timer) timer = setTimeout(push, Math.max(0, 120 - (Date.now() - last)));
    render();
  };
  el.addEventListener('pointerdown', e => {
    if (e.button || el.classList.contains('off')) return;
    el.setPointerCapture(e.pointerId); el.classList.add('held'); el.onpointermove = move; move(e);
  });
  const up = async () => {
    if (!el.onpointermove) return;
    el.onpointermove = null; el.classList.remove('held'); clearTimeout(timer); timer = 0;
    await change(value); done();
    const mine = value; setTimeout(() => { if (held[key] === mine && !el.onpointermove) { delete held[key]; render(); } }, 1200);   // until the speaker says the same
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
const along = (size, thumb) => x => Math.max(0, Math.min(1, (x * size - thumb / 2) / (size - thumb)));
const volume = () => held.volume ?? now()?.volume ?? 0;
slider($('#volume'), 'volume', { at: x => Math.round(along(68, 14)(x) * 100), change: v => { say(`Volume: ${v}%`, 1500); return ask('volume', v); } });
slider($('#pos'), 'pos', { at: x => along(248, 29)(x), live: false, change: p => { const s = p * (now()?.duration || 0); if (now()) { now().position = s; seenAt = Date.now(); } return ask('seek', s); } });
const nudge = d => { const v = Math.max(0, Math.min(100, volume() + d)); held.volume = v; say(`Volume: ${v}%`, 1500); render(); clearTimeout(nudge.t); nudge.t = setTimeout(async () => { await ask('volume', v); setTimeout(() => { if (held.volume === v) delete held.volume; }, 1200); }, 120); };
$('#main').addEventListener('wheel', e => nudge(e.deltaY < 0 ? 2 : -2), { passive: true });

/* ---- the rooms' mixer: group volume, up to 8 rooms, bass and treble */
let bands = [], bandKey = '';
function buildBands() {
  const rooms = [...st.rooms].sort((a, b) => b.grouped - a.grouped || a.name.localeCompare(b.name)).slice(0, 8);
  const key = rooms.map(r => r.uuid).join();
  if (bands.length && (key === bandKey || bands.some(b => b.el.classList.contains('held')))) return;
  bandKey = key; $('#bands').replaceChildren();
  const make = (key, x, name, get, change, title, off = () => false) => {
    const el = document.createElement('div'); el.className = 'band'; el.style.left = x + 'px'; el.append(document.createElement('b')); $('#bands').append(el);
    slider(el, key, { at: (_, y) => 1 - along(63, 11)(y), change: v => { say(title(v), 1500); return change(v); } });
    return { el, key, name, get, off, title };
  };
  const pct = v => Math.round(v * 100), tone = v => Math.round(v * 20 - 10);
  bands = [make('pre', 21, '', () => volume() / 100, v => ask('volume', pct(v)), v => `Group volume: ${pct(v)}%`)];
  rooms.forEach((r, i) => bands.push(make(r.uuid, 78 + i * 18, r.name, () => (st.rooms.find(x => x.uuid === r.uuid)?.volume ?? 0) / 100,
    v => ask('roomVolume', r.uuid, pct(v)), v => `${r.name}: ${pct(v)}%`, () => st.rooms.find(x => x.uuid === r.uuid)?.volume == null)));
  bands.push(make('bass', 222, 'BAS', () => ((st.tone?.bass ?? 0) + 10) / 20, v => ask('bass', tone(v)), v => `Bass: ${tone(v)}`, () => !st.tone));
  bands.push(make('treble', 240, 'TRE', () => ((st.tone?.treble ?? 0) + 10) / 20, v => ask('treble', tone(v)), v => `Treble: ${tone(v)}`, () => !st.tone));
  drawLabels();
}
function drawLabels() {
  const c = $('#labels').getContext('2d'); c.fillStyle = SKIN.colors.bg; c.fillRect(0, 0, 180, 9);   // covers the skin's own 60, 170, 310...
  for (const b of bands.slice(1)) {
    const x = parseInt(b.el.style.left) - 77, room = st.rooms.find(r => r.uuid === b.key), strip = textStrip(b.name.slice(0, 3));
    c.globalAlpha = room && !room.grouped ? .5 : 1;   // rooms outside this group are dimmed
    c.drawImage(strip, x, 2);
  }
  c.globalAlpha = 1;
}
function drawGraph() {
  const c = $('#graph').getContext('2d'), im = SKIN.img.eqmain;
  c.clearRect(0, 0, 113, 19); if (!im) return;
  c.drawImage(im, 0, 294, 113, 19, 0, 0, 113, 19);
  const pts = bands.slice(1).map(b => held[b.key] ?? b.get()); let was = null;
  for (let x = 0; x < 113 && pts.length > 1; x++) {
    const p = x / 112 * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(p)), t = p - i, y = Math.round((1 - (pts[i] + (pts[i + 1] - pts[i]) * t * t * (3 - 2 * t))) * 18);
    for (let k = Math.min(y, was ?? y); k <= Math.max(y, was ?? y); k++) c.drawImage(im, 115, 294 + k, 1, 1, x, k, 1, 1);
    was = y;
  }
}

/* ---- queue and library */
const queue = new List($('#queue'), {
  text: (it, i) => !it ? [`${i + 1}. ...`, ''] : [`${i + 1}. ${it.artist ? it.artist + ' - ' : ''}${it.title}`, it.duration ? mmss(it.duration) : ''],
  open: i => ask('playIndex', i + 1), current: () => (now()?.index || 0) - 1, menu: () => queueMenu(),
});
$('#queue').addEventListener('scroll', () => host.look(Math.floor($('#queue').scrollTop / ROW)));
const ROOT = [['Favorites', 'FV:2'], ['Sonos playlists', 'SQ:'], ['Artists', 'A:ALBUMARTIST'], ['Contributing artists', 'A:ARTIST'], ['Albums', 'A:ALBUM'], ['Genres', 'A:GENRE'], ['Composers', 'A:COMPOSER'], ['Songs', 'A:TRACKS'], ['Imported playlists', 'A:PLAYLISTS'], ['Folders', 'S:']]
  .map(([title, id]) => ({ title, id, container: true, root: true }));
let path = [{ title: 'Library', items: ROOT, total: ROOT.length }], loading = false;
const here = () => path[path.length - 1];
const items = new List($('#items'), {
  text: it => [`${it.container ? '\u25b8 ' : ''}${it.title}${it.artist && it.artist !== it.title ? ' - ' + it.artist : ''}`, it.kind || (it.duration ? mmss(it.duration) : '')],
  open: i => openItem(i), more: () => loadMore(),
  menu: async i => {
    if (i < 0 || here().items[i].root) return;
    const how = await host.menu([{ id: 'play', label: 'Play now' }, { id: 'add', label: 'Add to the queue' }, null, { id: 'replace', label: 'Replace the queue...' }]);
    if (how) enqueue(how);
  },
});
function showLib(keep) {
  const h = here(); items.set(h.items, keep);
  $('#lib-path').textContent = path.map(p => p.title).join(' / '); $('#lib-back').disabled = path.length < 2;
  $('#lib-note').textContent = loading ? 'Loading...' : h.total ? `${h.total.toLocaleString()} item${h.total === 1 ? '' : 's'}` : 'Nothing here';
}
async function enter(level) { path.push(level); showLib(); await loadMore(); }
async function loadMore() {
  const h = here(); if (loading || !h.id || (h.total != null && h.items.length >= h.total)) return;
  loading = true; if (h.total == null) showLib(true);
  const r = await ask('browse', h.id, h.items.length); loading = false;
  if (r) { h.items = h.items.concat(r.items); h.total = r.items.length ? r.total : h.items.length; } else h.total = h.items.length;
  if (h === here()) showLib(true); else loadMore();   // (gone elsewhere while it loaded)
}
function openItem(i) {
  const it = here().items[i];
  if (it.container) enter({ title: it.title, id: it.id, items: [], total: null });
  else { items.pick(i); enqueue('play'); }
}
function back() { if (path.length > 1) { path.pop(); showLib(); } }
async function enqueue(how) {
  const list = items.picked().map(i => here().items[i]).filter(it => !it.root);
  if (!list.length) return say('Pick something in the library first');
  if (how === 'replace' && queue.items.length && !await host.confirm(`Replace the ${queue.items.length.toLocaleString()} songs in this room's queue?`, 'Replace')) return;
  say(how === 'add' ? 'Adding...' : 'Loading...', 15000);
  if (await ask('enqueue', list, how)) say(how === 'add' ? 'Added to the queue' : 'Playing', 1500);
}
$('#lib-q').addEventListener('keydown', async e => {
  e.stopPropagation();
  if (e.key === 'Escape') return $('#items').focus();
  const q = e.target.value.trim(); if (e.key !== 'Enter' || !q) return;
  $('#lib-note').textContent = 'Searching...';
  const r = await ask('search', q); if (!r) return showLib(true);
  path = [path[0], { title: `"${q}"`, items: r, total: r.length }]; showLib(); $('#items').focus();
});
$('#lib-back').onclick = back; $('#lib-play').onclick = () => enqueue('play'); $('#lib-add').onclick = () => enqueue('add');

/* ---- menus */
const run = async (list, does) => { const id = await host.menu(list); if (id != null) { const [k, ...v] = id.split('|'); await does[k]?.(v.join('|')); } };
const roomItems = () => st.rooms.map((r, i) => ({ id: 'room|' + r.uuid, label: `${r.name}${i < 9 ? `  (${i + 1})` : ''}`, checked: r.uuid === st.active }));
const groupItems = () => [...st.rooms.map(r => ({ id: `${r.grouped ? 'ungroup' : 'group'}|${r.uuid}`, label: r.name, checked: r.grouped, disabled: r.uuid === st.active })), null,
  { id: 'all', label: 'All rooms together' }, { id: 'alone', label: 'Only this room' }];
const DOES = {
  room: id => ask('room', id),
  group: id => ask('group', id, true), ungroup: id => ask('group', id, false), all: () => ask('groupAll', true),
  alone: async () => { for (const r of st.rooms.filter(r => r.grouped && r.uuid !== st.active)) await ask('group', r.uuid, false); },
  skin: name => useSkin(name), folder: () => host.skinsFolder(), quit: () => host.close(),
  scale: n => { save({ scale: +n }); layout(); }, onTop: () => { save({ onTop: !cfg.onTop }); render(); },
  vis: () => { save({ vis: !cfg.vis }); }, update: () => getUpdate(), autoUpdate: () => save({ autoUpdate: !cfg.autoUpdate }), lib: () => toggle('lib'), eq: () => toggle('eq'), pl: () => toggle('pl'),
  remove: async () => { const p = queue.picked(); if (!p.length) return say('Nothing selected'); if (p.length > 20 && !await host.confirm(`Remove ${p.length.toLocaleString()} songs from the queue?`, 'Remove')) return; if (p.length === queue.items.length) await ask('clear'); else await ask('remove', p.map(i => i + 1)); },
  clear: async () => { if (await host.confirm(`Remove all ${queue.items.length.toLocaleString()} songs from this room's queue?`, 'Clear queue')) ask('clear'); },
  save: async () => { const d = new Date(), name = `Sonamp ${d.toLocaleDateString('sv')} ${d.toLocaleTimeString('sv').slice(0, 5)}`; if (await ask('save', name)) say(`Saved as "${name}"`); },
  selAll: () => queue.all(), selNone: () => { queue.sel.clear(); queue.draw(); },
};
async function mainMenu() {
  const skins = await host.skins();
  run([{ label: 'Room', items: roomItems(), disabled: !st.rooms.length }, { label: 'Group with this room', items: groupItems(), disabled: !st.rooms.length }, null,
    { id: 'lib', label: 'Library', checked: cfg.lib }, { id: 'eq', label: 'Rooms and tone', checked: cfg.eq }, { id: 'pl', label: 'Queue', checked: cfg.pl }, null,
    { label: 'Skins', items: [...skins.map(n => ({ id: 'skin|' + n, label: n.replace(/\.\w+$/, ''), checked: n === cfg.skin })), null, { id: 'folder', label: 'Open the skins folder' }] },
    { label: 'Size', items: [1, 2, 3].map(n => ({ id: 'scale|' + n, label: `${n}x`, checked: n === cfg.scale })) },
    { id: 'onTop', label: 'Always on top', checked: cfg.onTop }, { id: 'vis', label: 'Animation', checked: cfg.vis }, null,
    { id: 'update', label: newVersion ? `Update to ${newVersion}...` : 'Check for updates' }, { id: 'autoUpdate', label: 'Check for updates daily', checked: cfg.autoUpdate }, null, { id: 'quit', label: 'Quit' }], DOES);
}
const queueMenu = () => run([{ id: 'remove', label: 'Remove selected', disabled: !queue.sel.size }, { id: 'clear', label: 'Clear the queue...', disabled: !queue.items.length }, null, { id: 'save', label: 'Save as a Sonos playlist', disabled: !queue.items.length }], DOES);

/* ---- updates */
let newVersion = '';
host.onUpdate(u => {
  if (u.version) { newVersion = u.version; say(`Sonamp ${u.version} is out: see the menu`, 15000); }
  else say(`Updating: ${Math.min(100, Math.round(u.progress * 100))}%`, 60000);
});
async function getUpdate() {
  if (!newVersion) {
    say('Checking for updates...', 20000);
    const r = await host.checkUpdate();
    if (!r.version) return say(r.error ? `Update check: ${r.error}` : `Sonamp ${cfg.version} is the newest`, 4000);
    newVersion = r.version;
  }
  say('', 0);
  if (!await host.confirm(`Update Sonamp from ${cfg.version} to ${newVersion}? It restarts by itself. The music keeps playing.`, 'Update')) return;
  say('Updating...', 60000);
  const r = await host.installUpdate(); if (r.error) say(`Update: ${r.error}`, 8000); else say('', 0);
}

/* ---- buttons and keys */
const click = {
  '#m-menu': mainMenu, '#m-min': () => host.minimize(), '#m-close': () => host.close(), '#m-shade': () => shade($('#main')),
  '#room': () => run(roomItems(), DOES), '#prev': () => ask('previous'), '#play': () => ask('play'), '#pause': () => ask(now()?.state === 'paused' ? 'play' : 'pause'), '#stop': () => ask('stop'), '#next': () => ask('next'),
  '#eject': () => toggle('lib'), '#shuffle': () => ask('shuffle', !now()?.shuffle),
  '#repeat': async () => { const r = { off: 'all', all: 'one', one: 'off' }[now()?.repeat || 'off']; if (await ask('repeat', r)) say(`Repeat: ${r}`, 1500); },
  '#t-eq': () => toggle('eq'), '#eq-close': () => toggle('eq'), '#t-pl': () => toggle('pl'), '#pl-close': () => toggle('pl'), '#lib-close': () => toggle('lib'),
  '#eq-on': () => ask('mute', !now()?.mute), '#eq-auto': () => ask('loudness', !st.tone?.loudness), '#eq-presets': () => run(groupItems(), DOES),
  '#time': () => save({ remaining: !cfg.remaining }), '#vis': () => save({ vis: !cfg.vis }), '#balance': () => say('Sonos has no balance control', 1500),
  '#pl-add': () => { if (!cfg.lib) toggle('lib'); $('#items').focus(); }, '#pl-rem': () => run([{ id: 'remove', label: 'Remove selected', disabled: !queue.sel.size }, { id: 'clear', label: 'Clear the queue...' }], DOES),
  '#pl-sel': () => run([{ id: 'selAll', label: 'Select all' }, { id: 'selNone', label: 'Select none' }], DOES), '#pl-misc': () => { if (now()?.index) queue.show(now().index - 1, true); }, '#pl-list': queueMenu,
};
for (const [sel, fn] of Object.entries(click)) $(sel).addEventListener('click', fn);
$('#pl-mini').addEventListener('click', e => click[e.target.dataset.b]?.());
for (const b of document.querySelectorAll('.shader')) b.addEventListener('click', () => shade(b.closest('.win')));
$('#clutter').addEventListener('click', e => ({
  menu: mainMenu, onTop: DOES.onTop, vis: DOES.vis, scale: () => DOES.scale(cfg.scale === 1 ? 2 : 1),
  info: () => say(now()?.title ? [now().title, now().artist, now().album].filter(Boolean).join(' / ') : 'Nothing playing', 8000),
})[e.target.dataset.k]?.());
document.addEventListener('contextmenu', e => { e.preventDefault(); if (!e.target.closest('.list')) mainMenu(); });
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.altKey || e.metaKey) return;
  const inLib = $('#lib').contains(document.activeElement);
  const key = { z: '#prev', x: '#play', c: '#pause', v: '#stop', b: '#next', l: '#eject', s: '#shuffle', r: '#repeat' }[e.key.toLowerCase()];
  if (key) click[key]();
  else if (e.key === ' ' && e.target.tagName !== 'BUTTON') ask(now()?.state === 'playing' ? 'pause' : 'play');
  else if (e.key === '+' || e.key === '=' || (!inLib && e.key === 'ArrowUp')) nudge(2);
  else if (e.key === '-' || (!inLib && e.key === 'ArrowDown')) nudge(-2);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (now()?.duration) ask('seek', Math.max(0, Math.min(now().duration - 1, elapsed() + (e.key === 'ArrowLeft' ? -5 : 5)))); }
  else if (e.key === 'Delete' && !inLib) DOES.remove();
  else if (e.key === 'Backspace' && inLib) back();
  else if (e.key === '/') { if (!cfg.lib) toggle('lib'); $('#lib-q').focus(); }
  else if (/^[1-9]$/.test(e.key) && st.rooms[e.key - 1]) ask('room', st.rooms[e.key - 1].uuid);
  else return;
  e.preventDefault();
});

/* ---- window: the panels stack on the left, the library goes at the right */
function toggle(k) { save({ [k]: !cfg[k] }); layout(); if (k === 'lib' && cfg.lib) $('#items').focus(); }
function shade(el) { el.classList.toggle('shade'); layout(); }
function layout() {
  const tall = (k, h, bar) => k !== 'main' && !cfg[k] ? 0 : $('#' + k).classList.contains('shade') ? bar : h;
  document.documentElement.style.setProperty('--z', cfg.scale);
  for (const k of ['eq', 'pl', 'lib']) $('#' + k).classList.toggle('hidden', !cfg[k]);
  $('#pl').style.height = cfg.plHeight + 'px';
  const left = tall('main', 116, 14) + tall('eq', 116, 14) + tall('pl', cfg.plHeight, 20), h = Math.max(left, tall('lib', 232, 20));
  $('#lib').style.height = h + 'px';
  host.size((cfg.lib ? 550 : 275) * cfg.scale, h * cfg.scale);
  render();
}
$('#pl-size').addEventListener('pointerdown', e => {
  const el = e.target, y0 = e.screenY, h0 = cfg.plHeight; el.setPointerCapture(e.pointerId);
  el.onpointermove = m => { const h = Math.max(116, Math.min(696, Math.round((h0 + (m.screenY - y0) / cfg.scale) / 12) * 12 + 10)); if (h !== cfg.plHeight) { save({ plHeight: h }); layout(); } };
  el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
});
async function useSkin(name) {
  try { await loadSkin(await host.skin(name)); save({ skin: name }); marq.text = null; shownClock = ''; drawLabels(); drawInfo(); drawLibName(); render(); }
  catch (e) { say(`Skin: ${e.message}`, 5000); return false; }
  return true;
}
function drawLibName() {   // on a plate, as the playlist's title is part of its picture
  const c = $('#lib .name').getContext('2d'), s = textStrip('sonos library'); c.clearRect(0, 0, 74, 8); c.fillStyle = SKIN.colors.bg; c.fillRect(0, 0, 74, 8); c.drawImage(s, Math.floor((74 - s.width) / 2), 1);
}
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', async e => {
  e.preventDefault(); const f = e.dataTransfer.files[0]; if (!f) return;
  try { await host.addSkin(f.name, new Uint8Array(await f.arrayBuffer())); await useSkin(f.name); } catch (err) { say(err.message.replace(/^.*Error: /, ''), 5000); }
});

/* ---- drawing */
const elapsed = () => { const n = now(); if (!n) return 0; const t = n.position + (n.state === 'playing' ? (Date.now() - seenAt) / 1000 : 0); return n.duration ? Math.min(t, n.duration) : t; };
function render() {
  const n = now(), on = (sel, v) => $(sel).classList.toggle('on', !!v);
  $('#status').className = 's ' + (n?.state || 'stopped');
  on('#shuffle', n?.shuffle); on('#repeat', n && n.repeat !== 'off'); on('#t-eq', cfg.eq); on('#t-pl', cfg.pl); on('#eq-on', n && !n.mute); on('#eq-auto', st.tone?.loudness);
  on('#clutter i:nth-child(2)', cfg.onTop); on('#clutter i:nth-child(4)', cfg.scale > 1);
  const v = volume(); $('#volume').style.backgroundPositionY = -15 * Math.round(v / 100 * 27) + 'px'; $('#volume b').style.left = Math.round(v / 100 * 54) + 'px';
  $('#pos').classList.toggle('off', !n?.duration || n.state === 'stopped');
  $('#pos b').style.left = Math.round((held.pos ?? (n?.duration ? elapsed() / n.duration : 0)) * 219) + 'px';
  for (const b of bands) {
    const x = Math.max(0, Math.min(1, held[b.key] ?? b.get())), f = Math.round(x * 27);
    b.el.classList.toggle('off', b.off()); b.el.firstChild.style.top = Math.round((1 - x) * 52) + 'px';
    b.el.style.backgroundPosition = `${-(13 + f % 14 * 15)}px ${-(164 + Math.floor(f / 14) * 65)}px`;
    if (b.name) b.el.title = b.title(x);
  }
  drawGraph();
}
const marq = { text: null, strip: null, x: 0, hold: 0 };
function drawMarquee(t) {
  const n = now(), room = st.rooms.find(r => r.uuid === st.active)?.name, others = st.rooms.filter(r => r.grouped).length - 1;
  const song = n?.title ? `${n.index ? n.index + '. ' : ''}${n.artist ? n.artist + ' - ' : ''}${n.title}${n.duration ? ` (${mmss(n.duration)})` : ''}` : 'Sonamp';
  const text = held.pos != null && n ? `Seek to: ${mmss(held.pos * n.duration)}/${mmss(n.duration)}` : Date.now() < noteUntil ? note : st.error || (room ? `${room}${others > 0 ? ' +' + others : ''}: ${song}` : 'Looking for Sonos speakers...');
  if (text !== marq.text) { const long = text.length * 5 > 154; Object.assign(marq, { text, strip: textStrip(long ? text + '  ***  ' : text), x: 0, hold: t + 2000 }); $('#room').title = `${text}\n(click: pick a room)`; }
  const c = $('#marquee').getContext('2d'), w = marq.strip.width; c.clearRect(0, 0, 154, 6);
  if (w <= 154) return c.drawImage(marq.strip, 0, 0);
  if (t > marq.hold) marq.x = Math.floor((t - marq.hold) / 40) % w;
  c.drawImage(marq.strip, -marq.x, 0); c.drawImage(marq.strip, w - marq.x, 0);
}
function drawTime() {
  const c = $('#time').getContext('2d'), n = now(), ex = SKIN.img.nums_ex, im = ex || SKIN.img.numbers; c.clearRect(0, 0, 63, 13);
  if (!im || !n || n.state === 'stopped' || (n.state === 'paused' && Date.now() % 2000 > 1000)) return;
  const left = cfg.remaining && n.duration, s = Math.floor(left ? n.duration - elapsed() : elapsed()), m = Math.floor(s / 60);
  // (over 99 minutes there is no room: hours and minutes instead)
  const d = m > 99 ? [Math.floor(m / 60), m % 60] : [m, s % 60];
  [...d.map(v => String(Math.min(99, v)).padStart(2, '0')).join('')].forEach((ch, i) => c.drawImage(im, ch * 9, 0, 9, 13, [12, 24, 42, 54][i], 0, 9, 13));
  if (left) { if (ex) c.drawImage(im, 99, 0, 9, 13, 0, 0, 9, 13); else c.drawImage(im, 20, 6, 5, 1, 2, 6, 5, 1); }
}
const bars = Array.from({ length: 19 }, () => ({ v: 0, to: 0, peak: 0 }));
function drawVis() {   // made up: a speaker doesn't tell what it plays, only that it does
  const c = $('#vis').getContext('2d'), col = SKIN.vis; c.clearRect(0, 0, 76, 16);
  if (!cfg.vis || col.length < 24) return;
  const play = now()?.state === 'playing' && !now().mute;
  bars.forEach((b, i) => {
    if (play && Math.random() < .25) b.to = Math.random() ** 1.3 * 15 * (1 - i / 32);
    if (!play) b.to = 0;
    b.v += (b.to - b.v) * .35; b.peak = Math.max(b.peak - .25, b.v);
    const h = Math.round(b.v), p = Math.round(b.peak);
    for (let y = 0; y < h; y++) { c.fillStyle = col[2 + 15 - y]; c.fillRect(i * 4, 15 - y, 3, 1); }
    if (p > 0) { c.fillStyle = col[23]; c.fillRect(i * 4, 15 - p, 3, 1); }
  });
}
let last = 0, shownClock = '';
function frame(t) {
  requestAnimationFrame(frame); if (t - last < 40) return; last = t;
  drawMarquee(t); drawTime(); drawVis();
  const clock = now() && now().state !== 'stopped' ? mmss(elapsed()).padStart(5, '0').slice(-5) : '     ';
  if (clock !== shownClock) { shownClock = clock; const c = $('#pl-time').getContext('2d'); c.clearRect(0, 0, 25, 6); if (now()) c.drawImage(textStrip(clock), 0, 0); }
  if (held.pos == null && now()?.duration) $('#pos b').style.left = Math.round(elapsed() / now().duration * 219) + 'px';
}
function drawInfo() {
  const c = $('#pl-info').getContext('2d'); c.clearRect(0, 0, 90, 6);
  c.drawImage(textStrip(`${now()?.index || 0}/${queue.items.length}`), 0, 0);
}
let shownIndex = -1, shownRoom = null;
host.onState(s => {
  st = s; seenAt = Date.now(); buildBands(); drawLabels(); render();
  const i = now()?.index || 0;
  if (i !== shownIndex || st.active !== shownRoom) { shownIndex = i; shownRoom = st.active; queue.draw(); drawInfo(); if (i) queue.show(i - 1); }
});
let queueRoom = null;
host.onQueue(q => {
  if (q.items) { q.items.forEach((it, i) => { queue.items[q.start + i] = it; }); return queue.draw(); }
  const top = st.active === queueRoom ? $('#queue').scrollTop : null; queueRoom = st.active;   // (same room: stay where you were)
  queue.set(Array.from({ length: q.total })); drawInfo();
  if (top != null) $('#queue').scrollTop = top; else if (now()?.index) queue.show(now().index - 1, true);
});
window.addEventListener('focus', () => document.body.classList.add('focus'));
window.addEventListener('blur', () => document.body.classList.remove('focus'));

(async () => {
  cfg = await host.settings();
  if (!await useSkin(cfg.skin)) await useSkin('Classic.wsz');
  document.body.classList.toggle('focus', document.hasFocus());
  showLib(); layout(); requestAnimationFrame(frame); host.ready();
})();
