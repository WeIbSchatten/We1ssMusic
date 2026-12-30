export interface QueueItem { qid: string; ref: string; added_by?: string; order: number }
export type Repeat = 'none' | 'all' | 'one';

export interface Playback {
  version: number; moved: number; queue_rev: number; queue: QueueItem[]; current: string; playing: boolean;
  position_ms: number; at: string; started_at: string; repeat: Repeat; shuffle: boolean; volume: number; device_id: string;
}

export interface Command {
  op: 'set' | 'claim' | 'play' | 'pause' | 'seek' | 'jump' | 'next' | 'previous' | 'add_next' | 'add' | 'remove' | 'move' | 'clear' | 'repeat' | 'shuffle' | 'volume' | 'transfer' | 'report' | 'ended';
  qid?: string; after?: string; refs?: string[]; index?: number; position_ms?: number; playing?: boolean; value?: Repeat; on?: boolean;
  volume?: number; device_id?: string; seen?: number; ago_ms?: number;
}

export interface Device { id: string; name: string; platform: string }
export interface Member { id: string; name: string; online: boolean; approved: boolean }
export interface CircleRules { remote: boolean; open_library: boolean; auto_accept?: boolean; skip: boolean; reorder: boolean; volume: boolean }
export interface Circle extends CircleRules { code: string; host: string; me?: string; host_online: boolean; members: Member[] }
export interface GuestTitle { title: string; artist: string; duration_ms: number }

export const emptyPlayback = (): Playback => ({
  version: 0, moved: 0, queue_rev: 0, queue: [], current: '', playing: false, position_ms: 0, at: new Date(0).toISOString(),
  started_at: new Date(0).toISOString(), repeat: 'none', shuffle: false, volume: 100, device_id: '',
});

/** Where the music is at the moment `now` (server time). */
export function positionAt(s: Playback, now: number): number {
  return s.playing ? s.position_ms + Math.max(0, now - Date.parse(s.at)) : s.position_ms;
}

export interface Source {
  qid: string; ref: string; url: string; gainDb: number; durationMs: number;
  title: string; artist: string; album: string; artwork: string | null;
}

export type EngineEvent =
  | { type: 'status'; qid: string; positionMs: number; playing: boolean; buffering: boolean }
  | { type: 'advanced'; qid: string } // moved on to the prepared next track by itself, without a gap
  | { type: 'ended'; qid: string }
  | { type: 'error'; qid: string; message: string }
  | { type: 'pressed'; command: 'play' | 'pause' | 'next' | 'previous' }; // lock screen, headset, media keys

/** What makes the sound. There is one for phones, one for computers and one for a plain browser. */
export interface Engine {
  load(source: Source, positionMs: number, play: boolean): Promise<void>;
  /** Prepares what comes next, so that there is no gap. */
  prepare(next: Source | null): Promise<void>;
  play(): void;
  pause(): void;
  seek(positionMs: number): void;
  setVolume(share: number): void;
  stop(): void;
  listen(listener: (event: EngineEvent) => void): void;
}
