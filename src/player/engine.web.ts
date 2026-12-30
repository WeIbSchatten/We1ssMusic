import { inTauri } from '@/lib/desktop';
import { DesktopEngine } from '@/player/engine.desktop';
import { loudness } from '@/player/loudness';
import type { Engine, EngineEvent, Source } from '@/player/types';

/** A plain browser: used for development and tests of the screens. */
class BrowserEngine implements Engine {
  private audio = new Audio();
  private spare = new Audio();
  private now: Source | null = null;
  private next: Source | null = null;
  private volume = 1;
  private tell: (e: EngineEvent) => void = () => {};

  constructor() {
    for (const a of [this.audio, this.spare]) {
      a.preload = 'auto';
      const status = () => {
        if (a === this.audio && this.now) {
          this.tell({ type: 'status', qid: this.now.qid, positionMs: a.currentTime * 1000, playing: !a.paused, buffering: a.readyState < 3 && !a.paused });
        }
      };
      for (const name of ['timeupdate', 'playing', 'pause', 'waiting', 'seeked']) a.addEventListener(name, status);
      a.addEventListener('error', () => {
        if (a === this.audio && this.now && a.src) this.tell({ type: 'error', qid: this.now.qid, message: a.error?.message ?? 'error' });
      });
      a.addEventListener('ended', () => {
        if (a !== this.audio || !this.now) return;
        if (!this.next) {
          this.tell({ type: 'ended', qid: this.now.qid });
          return;
        }
        [this.audio, this.spare] = [this.spare, this.audio];
        this.now = this.next;
        this.next = null;
        this.level();
        void this.audio.play();
        this.tell({ type: 'advanced', qid: this.now.qid });
      });
    }
    navigator.mediaSession?.setActionHandler('nexttrack', () => this.tell({ type: 'pressed', command: 'next' }));
    navigator.mediaSession?.setActionHandler('previoustrack', () => this.tell({ type: 'pressed', command: 'previous' }));
    navigator.mediaSession?.setActionHandler('play', () => this.tell({ type: 'pressed', command: 'play' }));
    navigator.mediaSession?.setActionHandler('pause', () => this.tell({ type: 'pressed', command: 'pause' }));
  }
  listen(listener: (e: EngineEvent) => void): void {
    this.tell = listener;
  }
  async load(source: Source, positionMs: number, play: boolean): Promise<void> {
    this.now = source;
    this.next = null;
    this.audio.src = source.url;
    this.audio.currentTime = positionMs / 1000;
    this.level();
    if (play) await this.audio.play().catch((e: Error) => {
      // A newer track interrupts the older one; a browser wants a press before the first sound.
      if (e.name === 'NotAllowedError') this.tell({ type: 'pressed', command: 'pause' });
      else if (e.name !== 'AbortError') throw e;
    });
  }
  async prepare(next: Source | null): Promise<void> {
    this.next = next;
    if (next) this.spare.src = next.url;
    else this.spare.removeAttribute('src');
  }
  play(): void {
    void this.audio.play().catch(() => {});
  }
  pause(): void {
    this.audio.pause();
  }
  seek(positionMs: number): void {
    this.audio.currentTime = positionMs / 1000;
  }
  setVolume(share: number): void {
    this.volume = share;
    this.level();
  }
  stop(): void {
    this.now = this.next = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
  }
  private level(): void {
    if (this.now) this.audio.volume = loudness(this.volume, this.now.gainDb);
  }
}

export const makeEngine = (): Engine => (inTauri ? new DesktopEngine() : new BrowserEngine());
