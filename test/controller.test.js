const test = require('node:test');
const assert = require('node:assert/strict');
const { Controller, parseItems, seconds, hms } = require('../sonos/controller');
const { fakeSonos } = require('./fake-sonos');

const loaded = async c => { while (c.queue.items.includes(undefined)) await new Promise(r => setTimeout(r, 5)); };
async function setup(t, opts) {
  const home = await fakeSonos(opts), c = new Controller({ discover: async () => [home.rooms[0].base] });
  t.after(() => home.close());
  c.wanted = 'Kitchen';
  await c.poll(); await loaded(c);
  home.calls.length = 0;
  return { home, c, kitchen: home.rooms[0], den: home.rooms[1] };
}

test('reads rooms, song, tone and queue', async t => {
  const { c } = await setup(t, { queue: 1203 }), s = c.snapshot();
  assert.deepEqual(s.rooms.map(r => [r.name, r.volume, r.grouped]), [['Den & Bar', 20, false], ['Kitchen', 20, true]]);
  assert.equal(s.now.title, 'Song 1'); assert.equal(s.now.artist, 'AC/DC & Friends');
  assert.deepEqual([s.now.state, s.now.duration, s.now.position, s.now.index], ['paused', 200, 65, 1]);
  assert.deepEqual(s.tone, { bass: -3, treble: 4, loudness: true });
  assert.equal(c.queue.items.length, 1203); assert.equal(c.queue.items[1202].title, 'Song 1203');
});
test('the queue is only read again when it changed', async t => {
  const { c, home } = await setup(t, { queue: 700 });
  await c.poll(); assert.equal(home.did('Browse').length, 1);
  await c.do('clear'); await c.poll(); assert.equal(c.queue.items.length, 0);
});
test('a long queue loads what you look at first, without holding up the rest', async t => {
  const { c, home } = await setup(t); const starts = [];
  c.on('queue', q => { if (q.items) { starts.push(q.start); c.look = 950; } });
  for (let i = 0; i < 997; i++) home.queue.push('x'); home.state.track = 450; await c.do('stop');
  c.queue.key = ''; await c.poll(); assert.ok(starts.length < 10, 'poll waited for the queue');
  await loaded(c); assert.deepEqual(starts.slice(0, 2), [400, 900]); assert.equal(starts.length, 10);
});
test('volume keeps the rooms balanced and stays within 0-100', async t => {
  const { c, home } = await setup(t);
  await c.do('volume', 140);
  assert.deepEqual(home.calls.map(x => x.action), ['SnapshotGroupVolume', 'SetGroupVolume']);
  assert.equal(home.calls[1].args.DesiredVolume, '100');
});
test('shuffle and repeat are one mode on Sonos', async t => {
  const { c, home } = await setup(t);
  await c.do('repeat', 'one'); await c.poll(); await c.do('shuffle', true); await c.poll();
  assert.equal(home.state.mode, 'SHUFFLE_REPEAT_ONE');
  await c.do('repeat', 'off'); assert.equal(home.state.mode, 'SHUFFLE_NOREPEAT');
});
test('commands for a grouped room go to the group\'s main room', async t => {
  const { c, home, kitchen, den } = await setup(t);
  await c.do('group', den.uuid, true); await c.poll();
  assert.equal(den.lead, kitchen.uuid); assert.ok(c.snapshot().rooms.every(r => r.grouped));
  await c.do('room', den.uuid); await c.do('play');
  assert.equal(home.did('Play')[0].room, 'Kitchen');
  await c.do('group', den.uuid, false); assert.equal(den.lead, den.uuid);
});
test('playing from the queue leaves the radio first', async t => {
  const { c, home } = await setup(t);
  home.state.uri = 'x-sonosapi-stream:s1'; await c.do('playIndex', 2);
  assert.equal(home.state.uri, `x-rincon-queue:${home.rooms[0].uuid}#0`);
  assert.deepEqual(home.did('Seek')[0].args, { InstanceID: '0', Unit: 'TRACK_NR', Target: '2' });
  assert.equal(home.did('Play').length, 1);
});
test('removing songs goes from the end', async t => {
  const { c, home } = await setup(t, { queue: 5 });
  await c.do('remove', [1, 4, 2]); assert.deepEqual(home.queue, ['Song 3', 'Song 5']);
});
test('library items are added, played, or replace the queue', async t => {
  const { c, home } = await setup(t);
  const it = { id: 'A:ALBUM/x', parent: 'A:ALBUM', title: 'A & B', class: 'c', container: true, uri: 'x-rincon-playlist:R#A:ALBUM/x' };
  await c.do('enqueue', [it], 'add'); assert.equal(home.did('Play').length, 0); assert.equal(home.queue.length, 4);
  assert.match(home.did('AddURIToQueue')[0].args.EnqueuedURIMetaData, /<dc:title>A &amp; B<\/dc:title>/);
  await c.do('enqueue', [it], 'play'); assert.equal(home.did('Seek')[0].args.Target, '5');
  await c.do('enqueue', [it], 'replace'); assert.equal(home.queue.length, 1);
});
test('radio plays without touching the queue', async t => {
  const { c, home } = await setup(t), it = { title: 'FM', uri: 'x-sonosapi-stream:s1?sid=1', meta: '<DIDL-Lite/>' };
  await c.do('enqueue', [it], 'replace');
  assert.equal(home.state.uri, it.uri); assert.equal(home.queue.length, 3);
  await assert.rejects(c.do('enqueue', [it], 'add'), /not queued/);
  await assert.rejects(c.do('enqueue', [{ title: 'x', uri: '' }], 'play'), /own app/);
});
test('refusals are explained; unknown commands are refused', async t => {
  const { c, home } = await setup(t);
  home.state.fail = 'Next'; await assert.rejects(c.do('next'), /not possible right now/);
  await assert.rejects(c.do('constructor'), /Unknown command/);
});
test('speakers that vanish are reported, and found again', async t => {
  const { c, home } = await setup(t), find = c.find;
  c.rooms.forEach(r => { r.base = 'http://127.0.0.1:1'; }); c.hosts = []; c.find = async () => []; c.ticks = 1;
  await c.poll(); assert.match(c.snapshot().error, /unreachable/);
  await c.poll(); assert.match(c.snapshot().error, /No Sonos/); assert.equal(c.snapshot().now, null);
  c.find = find; await c.poll(); assert.equal(c.snapshot().error, ''); assert.equal(c.snapshot().rooms.length, 2);
});
test('an answer older than a change is thrown away', async t => {
  const { c } = await setup(t); let shown = 0; c.on('state', () => shown++);
  const poll = c.poll(); c.epoch++; await poll; assert.equal(shown, 0);
});
test('small parsers', () => {
  assert.equal(seconds('1:02:03'), 3723); assert.equal(seconds('NOT_IMPLEMENTED'), 0); assert.equal(hms(3723.4), '01:02:03');
  assert.deepEqual(parseItems(''), []);
});
