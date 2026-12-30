import type { Live } from '@/player/live';
import { applyLocal } from '@/player/local';
import { type Command, type Engine, type EngineEvent, type Playback, type Source, emptyPlayback, positionAt } from '@/player/types';

export interface Played { ref: string; playedAt: number; listenedMs: number; durationMs: number; skipped: boolean; shared: boolean }
export interface Host {
  me: string; // this device
  /** Finds the file or the address of a track; null when it cannot be played now. */
  source(qid: string, ref: string): Promise<Source | null>;
  newId(): string;
  played(p: Played): void;
  failed(ref: string, message: string): void;
  /** Asks for more music when the queue of a wave is about to end. */
  low?(): void;
}

const REPORT_EVERY = 10_000;
const DRIFT = 1500; // how far the sound may be from the server's idea before it is moved

/**
 * Keeps the sound of this device equal to the shared state. Online the server decides and this device
 * obeys when it is the chosen one; offline the same presses go through the local copy of the rules.
 */
export class Controller {
  state: Playback = emptyPlayback();
  buffering = false;
  onChange: () => void = () => {};

  private loaded: Source | null = null;
  private next: Source | null = null;
  private loading = '';
  private seen = 0; // the version the engine has followed
  private lastReport = 0;
  private listened = 0;
  private lastStatus: { at: number; playing: boolean } | null = null;
  private offlineStarted = false;
  private failures = 0;

  private suspended = false;
  private fresh = true; // nothing has been heard from the server since the app started

  constructor(private engine: Engine, private live: Live, private host: Host, private clock: () => number = Date.now) {
    this.resume();
    const [state, online] = [live.onState, live.onOnline];
    live.onState = () => {
      state();
      this.adopt();
    };
    live.onOnline = (on) => {
      online(on);
      if (on) this.cameBack();
      else this.wentOffline();
    };
  }

  /** Gives the engine up to another controller: a Circle takes the place of the person's own music. */
  suspend(): void {
    this.finishTrack(false);
    this.suspended = true;
    this.engine.stop();
    this.loaded = this.next = null;
    this.loading = '';
  }
  resume(): void {
    this.suspended = false;
    this.engine.listen((e) => this.heard(e));
    if (this.state.version > 0) this.follow(true);
  }

  /** The time the state is measured in. */
  now(): number {
    return this.clock() + (this.live.online ? this.live.offset : 0);
  }
  position(): number {
    return positionAt(this.state, this.now());
  }
  get here(): boolean {
    return !this.live.online || this.state.device_id === this.host.me;
  }
  get current() {
    return this.state.queue.find((i) => i.qid === this.state.current);
  }

  async do(c: Command): Promise<void> {
    if (['next', 'previous', 'jump', 'set', 'remove'].includes(c.op) && this.here) this.finishTrack(true, c);
    if (this.live.online) {
      await this.live.command(c);
      return;
    }
    this.fresh = false;
    const before = this.state;
    this.state = applyLocal(this.state, c, this.now(), this.host.newId);
    if (this.state !== before && this.state.playing) this.offlineStarted = true;
    this.follow(['seek', 'previous', 'play', 'set', 'jump', 'next'].includes(c.op));
    this.onChange();
  }

  private adopt(): void {
    const before = this.state;
    this.state = this.live.playback;
    // The app was closed while it played. Opening it again must not start the music by itself.
    if (this.fresh && this.state.playing && this.here && !this.loaded) {
      this.state = { ...this.state, playing: false };
      this.live.command({ op: 'pause' }).catch(() => {});
    }
    this.fresh = false;
    this.follow(this.state.moved > before.moved || this.state.device_id !== before.device_id);
    this.onChange();
  }

  private wentOffline(): void {
    if (this.state.device_id && this.state.device_id !== this.host.me) {
      // The sound is elsewhere and goes on there. Here the queue stays for "play here".
      this.state = { ...this.state, position_ms: this.position(), at: new Date(this.clock()).toISOString(), playing: false };
    } else {
      this.state = { ...this.state, position_ms: this.position(), at: new Date(this.clock()).toISOString() };
      this.offlineStarted = this.state.playing;
    }
    this.onChange();
  }

  private cameBack(): void {
    const mine = this.state;
    if (!this.offlineStarted || !mine.playing) return;
    this.offlineStarted = false;
    const index = mine.queue.findIndex((i) => i.qid === mine.current);
    if (index < 0) return;
    this.live
      .command({ op: 'claim', refs: mine.queue.map((i) => i.ref), index, position_ms: positionAt(mine, this.clock()), ago_ms: this.clock() - Date.parse(mine.started_at) })
      .catch(() => this.follow(true)); // somebody pressed play later elsewhere
  }

  /** Makes the engine do what the state says. */
  private follow(moved: boolean): void {
    const s = this.state;
    this.seen = s.version;
    if (this.suspended) return;
    this.engine.setVolume(s.volume / 100);
    const item = this.current;
    if (!this.here || !item) {
      if (this.loaded) {
        this.finishTrack(false);
        this.engine.stop();
        this.loaded = this.next = null;
      }
      this.loading = '';
      return;
    }
    if (this.loaded?.qid !== item.qid) {
      if (s.playing) {
        void this.load(item.qid, item.ref);
      } else if (this.loaded) {
        // Nothing is fetched while paused; "play" will do it.
        this.engine.stop();
        this.loaded = this.next = null;
      }
      return;
    }
    if (moved && Math.abs(this.position() - this.enginePosition()) > DRIFT) this.engine.seek(this.position());
    if (s.playing) this.engine.play();
    else this.engine.pause();
    void this.prepare();
  }

  private reported = { at: 0, position: 0, playing: false };
  private enginePosition(): number {
    return this.reported.position + (this.reported.playing ? this.clock() - this.reported.at : 0);
  }

  private async load(qid: string, ref: string): Promise<void> {
    if (this.loading === qid) return;
    this.loading = qid;
    this.buffering = true;
    const source = this.next?.qid === qid ? this.next : await this.host.source(qid, ref).catch(() => null);
    if (this.suspended || this.loading !== qid || this.state.current !== qid || !this.here) return;
    this.loading = '';
    if (!source) {
      this.broken(ref, 'unavailable');
      return;
    }
    this.loaded = source;
    this.next = null;
    this.listened = 0;
    this.lastStatus = null;
    this.reported = { at: this.clock(), position: this.position(), playing: this.state.playing };
    try {
      await this.engine.load(source, this.position(), this.state.playing);
    } catch (e) {
      this.broken(ref, String(e));
      return;
    }
    void this.prepare();
  }

  private upcoming() {
    const { queue, repeat } = this.state;
    const i = queue.findIndex((q) => q.qid === this.state.current);
    if (i < 0 || repeat === 'one') return undefined;
    return queue[i + 1] ?? (repeat === 'all' ? queue[0] : undefined);
  }

  private async prepare(): Promise<void> {
    const { queue } = this.state;
    if (queue.length - queue.findIndex((q) => q.qid === this.state.current) <= 5) this.host.low?.();
    const item = this.upcoming();
    if (item?.qid === this.next?.qid) return;
    if (!item) {
      this.next = null;
      await this.engine.prepare(null);
      return;
    }
    const source = await this.host.source(item.qid, item.ref).catch(() => null);
    if (this.upcoming()?.qid !== item.qid || !this.loaded) return;
    this.next = source;
    await this.engine.prepare(source);
  }

  private heard(e: EngineEvent): void {
    if (e.type === 'pressed') {
      void this.do({ op: e.command }).catch(() => {});
      return;
    }
    if (!this.here) return;
    if (e.type === 'advanced' && this.next?.qid === e.qid) {
      this.finishTrack(false);
      this.loaded = this.next;
      this.next = null;
      this.listened = 0;
      this.reported = { at: this.clock(), position: 0, playing: true };
      this.state = { ...this.state, current: e.qid, position_ms: 0, at: new Date(this.now()).toISOString() };
      this.report(true);
      this.onChange();
      void this.prepare();
      return;
    }
    if (e.qid !== this.loaded?.qid) return;
    if (e.type === 'status') {
      const now = this.clock();
      if (this.lastStatus?.playing) this.listened += Math.min(5000, now - this.lastStatus.at);
      this.lastStatus = { at: now, playing: e.playing && !e.buffering };
      this.reported = { at: now, position: e.positionMs, playing: e.playing && !e.buffering };
      if (e.playing && !e.buffering) this.failures = 0;
      if (this.buffering !== e.buffering) {
        this.buffering = e.buffering;
        this.onChange();
      }
      if (now - this.lastReport >= REPORT_EVERY && e.playing && !e.buffering) this.report(false);
    } else if (e.type === 'ended') {
      const { qid } = e;
      this.finishTrack(false);
      this.loaded = null; // so that "repeat one" loads the track again
      this.settle({ op: 'ended', qid, seen: this.seen });
    } else if (e.type === 'error') {
      this.broken(this.loaded.ref, e.message);
    }
  }

  private report(changed: boolean): void {
    if (!this.loaded) return;
    this.lastReport = this.clock();
    if (changed && this.host.low) this.host.low();
    this.settle({ op: 'report', qid: this.loaded.qid, playing: this.state.playing, position_ms: Math.max(0, Math.round(this.enginePosition())), seen: this.seen });
  }

  /** Tells the state what the engine has already done. */
  private settle(c: Command): void {
    if (this.live.online) {
      this.live.command(c).catch(() => {}); // stale: a newer command is on its way here
      return;
    }
    this.state = applyLocal(this.state, c, this.now(), this.host.newId);
    if (c.op === 'ended') this.follow(true);
    this.onChange();
  }

  private broken(ref: string, message: string): void {
    this.buffering = false;
    this.host.failed(ref, message);
    const qid = this.state.current;
    this.loaded = null;
    // Skips a broken track, but does not run through a whole queue without a network.
    if (++this.failures > 3) {
      this.failures = 0;
      void this.do({ op: 'pause' }).catch(() => {});
    } else {
      this.settle({ op: 'ended', qid, seen: this.seen });
    }
    this.onChange();
  }

  private finishTrack(pressed: boolean, c?: Command): void {
    const track = this.loaded;
    if (!track || (c?.op === 'remove' && c.qid !== track.qid)) return;
    if (this.lastStatus?.playing) this.listened += Math.min(5000, this.clock() - this.lastStatus.at);
    this.lastStatus = null;
    if (this.listened > 1000) {
      const item = this.state.queue.find((i) => i.qid === track.qid);
      this.host.played({
        ref: track.ref, playedAt: this.clock() - this.listened, listenedMs: Math.round(this.listened), durationMs: track.durationMs,
        skipped: pressed && c?.op === 'next', shared: !!item?.added_by,
      });
    }
    this.listened = 0;
  }
}
