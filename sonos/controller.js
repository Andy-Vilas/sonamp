// Everything the UI knows about the speakers, and everything it can ask of them.
// Polls instead of using UPnP events: those need the speakers to connect back, which firewalls block.
const { EventEmitter } = require('events');
const xml = require('./xml');
const { call } = require('./soap');
const { discover } = require('./discovery');

const DIDL = '<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" '
  + 'xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">';
const INST = { InstanceID: 0 };
const MASTER = { InstanceID: 0, Channel: 'Master' };
const MODES = {   // Sonos's name: [shuffle, repeat]
  NORMAL: [false, 'off'], REPEAT_ALL: [false, 'all'], REPEAT_ONE: [false, 'one'],
  SHUFFLE_NOREPEAT: [true, 'off'], SHUFFLE: [true, 'all'], SHUFFLE_REPEAT_ONE: [true, 'one'],
};
// things that play by themselves; anything else goes through the queue
const STREAM = /^(x-sonosapi-(stream|radio|hls):|x-rincon-(mp3radio|stream):|x-sonos-htastream:|hls-radio:|aac:|https?:)/;

const PAGE = 100;

const seconds = t => { const p = String(t).split(':').map(Number); return p.length === 3 && p.every(Number.isFinite) ? Math.round(p[0] * 3600 + p[1] * 60 + p[2]) : 0; };
const hms = s => { s = Math.max(0, Math.round(s)); return [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':'); };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

function parseTopology(state) {
  const rooms = [];
  for (const g of xml.all(xml.parse(state), 'ZoneGroup')) for (const m of g.children) {
    if (m.name !== 'ZoneGroupMember' || m.attrs.Invisible === '1') continue;   // (the second speaker of a stereo pair, a Sub...)
    let base; try { base = new URL(m.attrs.Location).origin; } catch { continue; }
    rooms.push({ uuid: m.attrs.UUID, name: m.attrs.ZoneName, base, coordinator: g.attrs.Coordinator });
  }
  return rooms.sort((a, b) => a.name.localeCompare(b.name));
}
function parseItems(didl) {
  const top = xml.find(xml.parse(didl || ''), 'DIDL-Lite');
  return (top?.children || []).filter(n => n.name === 'item' || n.name === 'container').map(n => {
    const kid = name => n.children.find(c => c.name === name);
    const res = kid('res');
    return {
      id: n.attrs.id || '', parent: n.attrs.parentID || '', container: n.name === 'container',
      title: kid('title')?.text || '', artist: kid('creator')?.text || '', album: kid('album')?.text || '',
      class: kid('class')?.text || '', uri: res?.text || '', duration: seconds(res?.attrs.duration),
      stream: kid('streamContent')?.text || '', meta: kid('resMD')?.text || '',
    };
  });
}
// what the speaker wants to know about something it is asked to play
function metadata(it) {
  if (it.meta) return it.meta;
  if (!it.id) return '';
  const tag = it.container ? 'container' : 'item';
  return `${DIDL}<${tag} id="${xml.escape(it.id)}" parentID="${xml.escape(it.parent)}" restricted="true"><dc:title>${xml.escape(it.title)}</dc:title>`
    + `<upnp:class>${xml.escape(it.class)}</upnp:class><desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">RINCON_AssociatedZPUDN</desc></${tag}></DIDL-Lite>`;
}

class Controller extends EventEmitter {
  constructor({ discover: find = discover } = {}) {
    super();
    this.find = find;
    this.rooms = []; this.active = null; this.now = null; this.levels = {}; this.tone = null;
    this.queue = { key: '', total: 0, items: [] }; this.look = 0;
    this.error = ''; this.epoch = 0; this.ticks = 0; this.running = false; this.hosts = [];
  }

  /* ---- lifecycle */
  start({ room = '', hosts = [] } = {}) {
    this.wanted = room; this.hosts = hosts; this.running = true;
    this.loop();
  }
  stop() { this.running = false; clearTimeout(this.timer); this.wake?.(); }
  async loop() {
    while (this.running) {
      await this.poll();
      if (!this.running) break;
      await new Promise(r => { this.wake = r; this.timer = setTimeout(r, this.rooms.length ? 1000 : 3000); });
    }
  }

  /* ---- reading */
  async poll() {
    const epoch = this.epoch;
    try {
      if (!this.rooms.length || this.ticks % 5 === 0) await this.readRooms();
      this.ticks++;
      if (!this.rooms.length) { this.error = 'No Sonos speakers found'; return this.publish(); }
      const [now] = await Promise.all([this.readNow(), this.readLevels()]);
      if (epoch !== this.epoch) return;   // something was changed meanwhile: these answers may be older than that
      this.now = now;
      this.error = '';
      this.publish();
      await this.readQueue();
    } catch (e) {
      if (e.code === 'NETWORK') this.ticks = 0;   // look the rooms up again next time
      this.error = e.message;
      this.publish();
    }
  }
  async readRooms() {
    const ask = async bases => {
      for (const base of bases) try {
        const rooms = parseTopology((await call(base, 'ZoneGroupTopology', 'GetZoneGroupState', {}, 2000)).ZoneGroupState);
        if (rooms.length) return rooms;
      } catch {}
      return null;
    };
    const known = [...new Set([...this.rooms.map(r => r.base), ...this.hosts])];
    const rooms = await ask(known) || await ask(await this.find()) || [];
    this.rooms = rooms;
    if (rooms.length) this.hosts = rooms.map(r => r.base);
    if (!rooms.some(r => r.uuid === this.active)) this.active = (rooms.find(r => r.name === this.wanted) || rooms[0])?.uuid || null;
  }
  room(uuid = this.active) {
    const r = this.rooms.find(x => x.uuid === uuid);
    if (!r) throw new Error('No such room');
    return r;
  }
  get lead() { return this.rooms.find(r => r.uuid === this.room().coordinator) || this.room(); }
  av(action, args = {}, room = this.lead) { return call(room.base, 'AVTransport', action, { ...INST, ...args }); }

  async readNow() {
    const lead = this.lead;
    const [t, p, m, s, gv, gm] = await Promise.all([
      this.av('GetTransportInfo', {}, lead), this.av('GetPositionInfo', {}, lead), this.av('GetMediaInfo', {}, lead), this.av('GetTransportSettings', {}, lead),
      call(lead.base, 'GroupRenderingControl', 'GetGroupVolume', INST), call(lead.base, 'GroupRenderingControl', 'GetGroupMute', INST),
    ]);
    const tr = parseItems(p.TrackMetaData)[0] || {}, src = parseItems(m.CurrentURIMetaData)[0] || {};
    const uri = m.CurrentURI || '', queued = uri.startsWith('x-rincon-queue:');
    let { title = '', artist = '' } = tr;
    if (uri.startsWith('x-sonos-htastream:')) { title = 'TV'; artist = ''; }
    else if (uri.startsWith('x-rincon-stream:')) { title = 'Line-in'; artist = ''; }
    else if (!queued && uri) {   // radio: the station, and the song if it says one
      const song = tr.stream && !/^ZPSTR_/.test(tr.stream) ? tr.stream : (artist ? title : '');
      title = [src.title, song].filter(Boolean).join(': ') || title;
    }
    const [shuffle, repeat] = MODES[s.PlayMode] || MODES.NORMAL;
    return {
      lead: lead.uuid, state: { PLAYING: 'playing', TRANSITIONING: 'playing', PAUSED_PLAYBACK: 'paused' }[t.CurrentTransportState] || 'stopped',
      title, artist, album: tr.album || '', duration: seconds(p.TrackDuration), position: seconds(p.RelTime),
      index: queued ? Number(p.Track) || 0 : 0, queued, uri, shuffle, repeat,
      volume: Number(gv.CurrentVolume), mute: gm.CurrentMute === '1',
    };
  }
  async readLevels() {
    const get = (r, action, args) => call(r.base, 'RenderingControl', action, args, 2000);
    await Promise.all(this.rooms.map(async r => {
      try {
        const v = await get(r, 'GetVolume', MASTER);
        this.levels[r.uuid] = Number(v.CurrentVolume);
      } catch { delete this.levels[r.uuid]; }   // one room switched off must not stop the others
    }));
    const r = this.room();
    const [b, t, l] = await Promise.all([get(r, 'GetBass', INST), get(r, 'GetTreble', INST), get(r, 'GetLoudness', MASTER)]);
    this.tone = { bass: Number(b.CurrentBass), treble: Number(t.CurrentTreble), loudness: l.CurrentLoudness === '1' };
  }
  async browse(id, start = 0, count = 200) {
    const r = await call(this.lead.base, 'ContentDirectory', 'Browse', {
      ObjectID: id, BrowseFlag: 'BrowseDirectChildren', Filter: '*', StartingIndex: start, RequestedCount: count, SortCriteria: '',
    }, 15000);
    return { items: parseItems(r.Result), total: Number(r.TotalMatches) || 0, update: r.UpdateID, returned: Number(r.NumberReturned) || 0 };
  }
  // Speakers need about a second per 1000 songs, so a long queue comes in pages, first the ones you look at.
  // Tells 'queue' { total } when there is a new one, then { start, items } for each page.
  async readQueue() {
    const lead = this.lead.uuid, first = await this.browse('Q:0', 0, 1);
    const key = `${lead}/${first.update}/${first.total}`;
    if (key === this.queue.key) return;
    const q = this.queue = { key, total: first.total, items: new Array(first.total) };
    const todo = new Set(Array.from({ length: Math.ceil(first.total / PAGE) }, (_, i) => i));
    this.look = this.now?.lead === lead ? Math.max(0, this.now.index - 1) : 0;
    this.emit('queue', { total: q.total });
    this.loadQueue(q, todo).catch(() => { if (this.queue === q) this.queue = { key: '', total: 0, items: [] }; });   // (read again at the next poll)
  }
  async loadQueue(q, todo) {
    while (todo.size && this.queue === q && this.lead.uuid === q.key.split('/')[0]) {
      const near = Math.floor(this.look / PAGE), page = [...todo].reduce((a, b) => Math.abs(b - near) < Math.abs(a - near) ? b : a);
      const start = page * PAGE, { items } = await this.browse('Q:0', start, PAGE);
      if (this.queue !== q) return;
      items.forEach((it, i) => { q.items[start + i] = it; });
      todo.delete(page);
      this.emit('queue', { start, items });
    }
    if (todo.size && this.queue === q) this.queue = { key: '', total: 0, items: [] };
  }
  snapshot() {
    const lead = this.active && this.rooms.length ? this.lead.uuid : null;
    return {
      active: this.active, error: this.error, now: this.now?.lead === lead ? this.now : null, tone: this.tone,
      rooms: this.rooms.map(r => ({ uuid: r.uuid, name: r.name, volume: this.levels[r.uuid] ?? null, grouped: r.coordinator === lead })),
    };
  }
  publish() { this.emit('state', this.snapshot()); }

  /* ---- changing: do(name, ...args), only the names in COMMANDS */
  async do(name, ...args) {
    if (!Object.hasOwn(COMMANDS, name)) throw new Error('Unknown command');
    this.epoch++;
    try { return await COMMANDS[name].call(this, ...args); }
    finally { this.epoch++; clearTimeout(this.timer); this.wake?.(); }
  }
  async useQueue() {
    const uri = `x-rincon-queue:${this.lead.uuid}#0`;
    if ((await this.av('GetMediaInfo')).CurrentURI !== uri) await this.av('SetAVTransportURI', { CurrentURI: uri, CurrentURIMetaData: '' });
  }
  setMode(shuffle, repeat) {
    const mode = Object.keys(MODES).find(k => MODES[k][0] === shuffle && MODES[k][1] === repeat);
    return this.av('SetPlayMode', { NewPlayMode: mode });
  }
}

const COMMANDS = {
  room(uuid) { this.active = this.room(uuid).uuid; this.wanted = this.room().name; this.tone = null; this.publish(); },
  play() { return this.av('Play', { Speed: 1 }); },
  pause() { return this.av('Pause'); },
  stop() { return this.av('Stop'); },
  next() { return this.av('Next'); },
  previous() { return this.av('Previous'); },
  seek(s) { return this.av('Seek', { Unit: 'REL_TIME', Target: hms(s) }); },
  shuffle(on) { return this.setMode(!!on, this.now?.repeat || 'off'); },
  repeat(kind) { return this.setMode(!!this.now?.shuffle, ['all', 'one'].includes(kind) ? kind : 'off'); },

  async volume(v) {
    const b = this.lead.base;
    await call(b, 'GroupRenderingControl', 'SnapshotGroupVolume', INST);   // keeps the rooms' balance
    await call(b, 'GroupRenderingControl', 'SetGroupVolume', { ...INST, DesiredVolume: clamp(v, 0, 100) });
  },
  mute(on) { return call(this.lead.base, 'GroupRenderingControl', 'SetGroupMute', { ...INST, DesiredMute: on ? 1 : 0 }); },
  roomVolume(uuid, v) { return call(this.room(uuid).base, 'RenderingControl', 'SetVolume', { ...MASTER, DesiredVolume: clamp(v, 0, 100) }); },
  bass(v) { return call(this.room().base, 'RenderingControl', 'SetBass', { ...INST, DesiredBass: clamp(v, -10, 10) }); },
  treble(v) { return call(this.room().base, 'RenderingControl', 'SetTreble', { ...INST, DesiredTreble: clamp(v, -10, 10) }); },
  loudness(on) { return call(this.room().base, 'RenderingControl', 'SetLoudness', { ...MASTER, DesiredLoudness: on ? 1 : 0 }); },

  // put a room in the active group, or take it out
  async group(uuid, on) {
    const r = this.room(uuid);
    if (on) await this.av('SetAVTransportURI', { CurrentURI: `x-rincon:${this.lead.uuid}`, CurrentURIMetaData: '' }, r);
    else await this.av('BecomeCoordinatorOfStandaloneGroup', {}, r);
    this.ticks = 0;
  },
  async groupAll(on) {
    const lead = this.lead;
    for (const r of this.rooms) {
      if (r.uuid === lead.uuid || (r.coordinator === lead.uuid) === !!on) continue;
      await COMMANDS.group.call(this, r.uuid, on);
    }
  },

  async playIndex(n) {   // 1 = the queue's first song
    await this.useQueue();
    await this.av('Seek', { Unit: 'TRACK_NR', Target: clamp(n, 1, 1e6) });
    await this.av('Play', { Speed: 1 });
  },
  async remove(indexes) {   // from the end, so the numbers before stay right
    for (const n of [...new Set(indexes)].sort((a, b) => b - a)) await this.av('RemoveTrackFromQueue', { ObjectID: `Q:0/${clamp(n, 1, 1e6)}`, UpdateID: 0 });
  },
  clear() { return this.av('RemoveAllTracksFromQueue'); },
  save(title) { return this.av('SaveQueue', { Title: String(title), ObjectID: '' }); },

  browse(id, start) { return this.browse(String(id), clamp(start, 0, 1e6)); },
  async search(q) {
    const term = encodeURIComponent(String(q).trim());
    const parts = await Promise.all([['A:ARTIST', 'Artist'], ['A:ALBUM', 'Album'], ['A:TRACKS', 'Song']].map(async ([id, kind]) =>
      (await this.browse(`${id}:${term}`, 0, 100)).items.map(it => ({ ...it, kind }))));
    return parts.flat();
  },
  // items from browse/search. how: 'add' (end of the queue), 'play' (add, and play them), 'replace' (empty the queue first)
  async enqueue(items, how = 'add') {
    if (!items.length) return;
    if (items.some(it => !it.uri)) throw new Error('Sonos can only open that in its own app');
    if (items.length === 1 && STREAM.test(items[0].uri)) {
      if (how === 'add') throw new Error('Radio can be played, not queued');
      await this.av('SetAVTransportURI', { CurrentURI: items[0].uri, CurrentURIMetaData: metadata(items[0]) });
      return this.av('Play', { Speed: 1 });
    }
    if (how === 'replace') await this.av('RemoveAllTracksFromQueue');
    let first = 0;
    for (const it of items) {
      const r = await this.av('AddURIToQueue', { EnqueuedURI: it.uri, EnqueuedURIMetaData: metadata(it), DesiredFirstTrackNumberEnqueued: 0, EnqueueAsNext: 0 });
      first ||= Number(r.FirstTrackNumberEnqueued);
    }
    if (how !== 'add') await COMMANDS.playIndex.call(this, first || 1);
  },
};

module.exports = { Controller, parseTopology, parseItems, metadata, seconds, hms };
