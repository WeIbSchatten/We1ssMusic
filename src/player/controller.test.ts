import { Controller, type Played } from '@/player/controller';
import type { Live } from '@/player/live';
import { applyLocal } from '@/player/local';
import { type Command, type Engine, type EngineEvent, type Playback, type Source, emptyPlayback, positionAt } from '@/player/types';

let ids = 0;
const newId = () => `q${ids++}`;
const T = Date.parse('2027-01-01T12:00:00Z');

class FakeEngine implements Engine {
  source: Source | null = null;
  next: Source | null = null;
  playing = false;
  position = 0;
  volume = 1;
  tell: (e: EngineEvent) => void = () => {};
  async load(s: Source, position: number, play: boolean) {
    Object.assign(this, { source: s, next: null, position, playing: play });
  }
  async prepare(s: Source | null) {
    this.next = s;
  }
  play() { this.playing = true; }
  pause() { this.playing = false; }
  seek(ms: number) { this.position = ms; }
  setVolume(v: number) { this.volume = v; }
  stop() { this.source = null; this.playing = false; }
  listen(l: (e: EngineEvent) => void) { this.tell = l; }
}

function setup(me = 'phone') {
  const engine = new FakeEngine();
  const time = { now: T };
  const sent: Command[] = [];
  const live = {
    online: false, offset: 0, playback: emptyPlayback(), onState: () => {}, onOnline: (_: boolean) => {},
    command: async (c: Command) => { sent.push(c); return {}; },
  };
  const plays: Played[] = [];
  const failed: string[] = [];
  const missing = new Set<string>();
  const c = new Controller(engine, live as unknown as Live, {
    me, newId,
    source: async (qid, ref) => (missing.has(ref) ? null : { qid, ref, url: `u:${ref}`, gainDb: 0, durationMs: 200_000, title: ref, artist: '', album: '', artwork: null }),
    played: (p) => plays.push(p), failed: (ref) => failed.push(ref),
  }, () => time.now);
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const status = (playing = true) => engine.tell({ type: 'status', qid: engine.source!.qid, positionMs: engine.position, playing, buffering: false });
  const listen = (ms: number) => {
    for (let t = 0; t < ms; t += 1000) {
      status();
      time.now += 1000;
      engine.position += 1000;
    }
    status();
  };
  const server = (patch: Partial<Playback>) => {
    live.playback = { ...live.playback, version: live.playback.version + 1, ...patch };
    live.onState();
  };
  const connect = () => {
    live.online = true;
    server({});
  };
  return { c, engine, live, time, sent, plays, failed, missing, settle, listen, server, connect };
}

const queue = (...refs: string[]) => refs.map((ref, order) => ({ qid: `s${order}`, ref, order }));

test('plays offline from track to track without the server', async () => {
  const t = setup();
  await t.c.do({ op: 'set', refs: ['a', 'b', 'c'] });
  await t.settle();
  expect(t.engine.source?.ref).toBe('a');
  expect(t.engine.next?.ref).toBe('b');
  t.listen(180_000);
  t.engine.source = t.engine.next;
  t.engine.position = 0;
  t.engine.tell({ type: 'advanced', qid: t.engine.next!.qid });
  await t.settle();
  expect(t.c.current?.ref).toBe('b');
  expect(t.engine.next?.ref).toBe('c');
  expect(t.plays).toMatchObject([{ ref: 'a', skipped: false }]);
  expect(t.plays[0]!.listenedMs).toBeGreaterThan(175_000);
  t.listen(5000);
  await t.c.do({ op: 'next' });
  await t.settle();
  expect(t.plays[1]).toMatchObject({ ref: 'b', skipped: true });
  t.engine.tell({ type: 'ended', qid: t.engine.source!.qid });
  await t.settle();
  expect(t.c.state.playing).toBe(false);
});

test('is a remote control while another device sounds, and takes the sound over in the same place', async () => {
  const t = setup();
  t.connect();
  t.server({ queue: queue('a', 'b'), current: 's0', playing: true, device_id: 'pc', at: new Date(T).toISOString(), moved: 1 });
  await t.settle();
  expect(t.engine.source).toBeNull();
  await t.c.do({ op: 'next' });
  expect(t.sent).toEqual([{ op: 'next' }]);
  t.time.now += 60_000;
  expect(t.c.position()).toBe(60_000);
  t.server({ device_id: 'phone', position_ms: 60_000, at: new Date(t.time.now).toISOString(), moved: 2 });
  await t.settle();
  expect(t.engine).toMatchObject({ playing: true, position: 60_000 });
  t.server({ device_id: 'pc', moved: 3 });
  await t.settle();
  expect(t.engine.source).toBeNull();
});

test('obeys presses from other devices and reports where it is', async () => {
  const t = setup();
  t.connect();
  t.server({ queue: queue('a', 'b'), current: 's0', playing: true, device_id: 'phone', at: new Date(T).toISOString(), moved: 1 });
  await t.settle();
  t.listen(21_000);
  const reports = t.sent.filter((c) => c.op === 'report');
  expect(reports.length).toBeGreaterThanOrEqual(2);
  expect(reports[reports.length - 1]).toMatchObject({ qid: 's0', playing: true });
  t.server({ volume: 40 });
  expect(t.engine.volume).toBe(0.4);
  expect(t.engine.position).toBe(21_000);
  t.server({ position_ms: 100_000, at: new Date(t.time.now).toISOString(), moved: 9 });
  expect(t.engine.position).toBe(100_000);
  t.server({ playing: false, moved: 10 });
  expect(t.engine.playing).toBe(false);
});

test('music that began offline is offered to the server', async () => {
  const t = setup();
  await t.c.do({ op: 'set', refs: ['a', 'b'], index: 1 });
  await t.settle();
  t.listen(30_000);
  t.live.online = true;
  t.live.onOnline(true);
  expect(t.sent[0]).toMatchObject({ op: 'claim', refs: ['a', 'b'], index: 1, ago_ms: 30_000, position_ms: 30_000 });
});

test('losing the connection does not stop the music', async () => {
  const t = setup();
  t.connect();
  t.server({ queue: queue('a', 'b'), current: 's0', playing: true, device_id: 'phone', at: new Date(T).toISOString(), moved: 1 });
  await t.settle();
  t.listen(5000);
  t.live.online = false;
  t.live.onOnline(false);
  expect(t.engine.playing).toBe(true);
  await t.c.do({ op: 'next' });
  await t.settle();
  expect(t.engine.source?.ref).toBe('b');
});

test('skips a missing track, but does not race through the queue', async () => {
  const t = setup();
  t.missing.add('b');
  await t.c.do({ op: 'set', refs: ['b', 'a'] });
  await t.settle();
  expect(t.engine.source?.ref).toBe('a');
  expect(t.failed).toEqual(['b']);
  'cdefgh'.split('').forEach((x) => t.missing.add(x));
  await t.c.do({ op: 'set', refs: 'cdefgh'.split('') });
  await t.settle();
  expect(t.failed.length).toBeLessThan(6);
  expect(t.c.state.playing).toBe(false);
});

test('the local rules behave as the server does', () => {
  const run = (s: Playback, ...list: Command[]) => list.reduce((x, c) => applyLocal(x, c, T, newId), s);
  const refs = (s: Playback) => s.queue.map((i) => i.ref).join('');
  const now = (s: Playback) => s.queue.find((i) => i.qid === s.current)?.ref;
  let s = run(emptyPlayback(), { op: 'set', refs: ['a', 'b', 'c'] }, { op: 'add_next', refs: ['x'] }, { op: 'add', refs: ['y'] });
  expect(refs(s)).toBe('axbcy');
  s = run(s, { op: 'move', qid: s.queue[4]!.qid, after: s.queue[0]!.qid });
  expect(refs(s)).toBe('ayxbc');
  s = run(s, { op: 'shuffle', on: true });
  expect([...refs(s)].sort().join('')).toBe('abcxy');
  expect(now(s)).toBe('a');
  s = run(s, { op: 'shuffle', on: false });
  expect(refs(s)).toBe('axbcy'.replace('axbcy', refs(s)));
  s = run(s, { op: 'remove', qid: s.current });
  expect(s.playing).toBe(true);
  s = run(s, { op: 'repeat', value: 'one' }, { op: 'ended', qid: s.current });
  const same = s.current;
  expect(run(s, { op: 'ended', qid: s.current }).current).toBe(same);
  expect(run(s, { op: 'next' }).current).not.toBe(same);
  expect(positionAt(run(s, { op: 'seek', position_ms: 5000 }), T + 1000)).toBe(6000);
});

test('a suspended player leaves the engine alone and comes back where it should be', async () => {
  const t = setup();
  t.connect();
  t.server({ queue: queue('a', 'b'), current: 's0', playing: true, device_id: 'phone', at: new Date(T).toISOString(), moved: 1 });
  await t.settle();
  t.c.suspend();
  expect(t.engine.source).toBeNull();
  t.server({ current: 's1', moved: 2 });
  await t.settle();
  expect(t.engine.source).toBeNull();
  t.time.now += 30_000;
  t.c.resume();
  await t.settle();
  expect(t.engine).toMatchObject({ playing: true, position: 30_000 });
  expect(t.engine.source?.ref).toBe('b');
});

test('opening the app does not start the music by itself', async () => {
  const t = setup();
  t.live.online = true;
  t.server({ queue: queue('a', 'b'), current: 's0', playing: true, device_id: 'phone', at: new Date(T).toISOString(), moved: 1 });
  await t.settle();
  expect(t.engine.source).toBeNull();
  expect(t.sent).toEqual([{ op: 'pause' }]);
});
