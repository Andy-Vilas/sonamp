// A pretend household, one port per room. Remembers every call made to it.
// songs: [[title, artist, 'm:ss']]; library: { id: [[title, artist]] }; volumes: one per room
const http = require('http');
const xml = require('../sonos/xml');

async function fakeSonos({ queue = 3, names = ['Kitchen', 'Den & Bar'], songs = null, library = {}, volumes = [] } = {}) {
  const calls = [], servers = [], rooms = [];
  const q = songs ? songs.map(s => s[0]) : Array.from({ length: queue }, (_, i) => `Song ${i + 1}`);
  const info = t => songs?.find(s => s[0] === t) || [t, 'AC/DC & Friends', '3:20'];
  let update = 1;
  const state = { transport: 'PAUSED_PLAYBACK', mode: 'NORMAL', uri: null, track: 1, volume: 20, mute: 0, fail: null };
  const topology = () => {
    const leads = [...new Set(rooms.map(r => r.lead))];
    return `<ZoneGroupState><ZoneGroups>${leads.map(l => `<ZoneGroup Coordinator="${l}" ID="${l}:1">${rooms.filter(r => r.lead === l).map(r =>
      `<ZoneGroupMember UUID="${r.uuid}" Location="${r.base}/xml/device_description.xml" ZoneName="${xml.escape(r.name)}"/>`).join('')}<ZoneGroupMember UUID="SUB" Location="http://127.0.0.1:1/x" ZoneName="Sub" Invisible="1"/></ZoneGroup>`).join('')}</ZoneGroups></ZoneGroupState>`;
  };
  const didl = inner => `<DIDL-Lite xmlns:dc="a" xmlns:upnp="b">${inner}</DIDL-Lite>`;
  const song = (t, i) => `<item id="Q:0/${i + 1}" parentID="Q:0"><res duration="0:0${info(t)[2]}">x-file-cifs://nas/${i}.mp3</res><dc:title>${xml.escape(t)}</dc:title><dc:creator>${xml.escape(info(t)[1])}</dc:creator></item>`;
  const answer = (room, action, a) => {
    switch (action) {
      case 'GetZoneGroupState': return { ZoneGroupState: topology() };
      case 'GetTransportInfo': return { CurrentTransportState: state.transport };
      case 'GetPositionInfo': return { Track: state.track, TrackDuration: `0:0${info(q[state.track - 1])[2]}`, RelTime: '0:01:05', TrackMetaData: didl(song(q[state.track - 1] || '', state.track - 1)) };
      case 'GetMediaInfo': return { CurrentURI: state.uri ?? `x-rincon-queue:${room.uuid}#0`, CurrentURIMetaData: '' };
      case 'GetTransportSettings': return { PlayMode: state.mode };
      case 'SetPlayMode': state.mode = a.NewPlayMode; return {};
      case 'GetVolume': return { CurrentVolume: volumes[rooms.indexOf(room)] ?? state.volume };
      case 'GetGroupVolume': return { CurrentVolume: state.volume };
      case 'GetGroupMute': return { CurrentMute: state.mute };
      case 'GetBass': return { CurrentBass: -3 };
      case 'GetTreble': return { CurrentTreble: 4 };
      case 'GetLoudness': return { CurrentLoudness: 1 };
      case 'SetAVTransportURI': if (a.CurrentURI.startsWith('x-rincon:')) room.lead = a.CurrentURI.slice(9); else state.uri = a.CurrentURI; return {};
      case 'BecomeCoordinatorOfStandaloneGroup': room.lead = room.uuid; return {};
      case 'Play': state.transport = 'PLAYING'; return {};
      case 'AddURIToQueue': q.push(a.EnqueuedURI); update++; return { FirstTrackNumberEnqueued: q.length, NumTracksAdded: 1, NewQueueLength: q.length };
      case 'RemoveTrackFromQueue': q.splice(+a.ObjectID.slice(4) - 1, 1); update++; return {};
      case 'RemoveAllTracksFromQueue': q.length = 0; update++; return {};
      case 'Browse': {
        const list = a.ObjectID === 'Q:0' ? q.map(song) : (library[a.ObjectID] || []).map(([t, by], i) =>
          `<container id="${a.ObjectID}/${i}" parentID="${a.ObjectID}"><dc:title>${xml.escape(t)}</dc:title><dc:creator>${xml.escape(by)}</dc:creator></container>`);
        const part = list.slice(+a.StartingIndex, +a.StartingIndex + +a.RequestedCount);
        return { Result: didl(part.join('')), NumberReturned: part.length, TotalMatches: list.length, UpdateID: update };
      }
      default: return {};
    }
  };
  for (const name of names) {
    const room = { name, uuid: `RINCON_${rooms.length + 1}` }; room.lead = room.uuid;
    const server = http.createServer(async (req, res) => {
      let body = ''; for await (const c of req) body += c;
      const action = /#(\w+)"/.exec(req.headers.soapaction)[1];
      const node = xml.find(xml.parse(body), action), args = Object.fromEntries(node.children.map(c => [c.name, c.text]));
      calls.push({ room: room.name, action, args });
      if (state.fail === action) { res.writeHead(500); return res.end('<s:Envelope><s:Body><s:Fault><detail><UPnPError><errorCode>701</errorCode></UPnPError></detail></s:Fault></s:Body></s:Envelope>'); }
      res.end(`<s:Envelope><s:Body><u:${action}Response>${Object.entries(answer(room, action, args)).map(([k, v]) => `<${k}>${xml.escape(v)}</${k}>`).join('')}</u:${action}Response></s:Body></s:Envelope>`);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    room.base = `http://127.0.0.1:${server.address().port}`; rooms.push(room); servers.push(server);
  }
  return { calls, state, rooms, queue: q, did: name => calls.filter(c => c.action === name), close: () => servers.forEach(s => { s.closeAllConnections(); s.close(); }) };
}
module.exports = { fakeSonos };
