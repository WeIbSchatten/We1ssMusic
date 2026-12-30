import { invoke, listen } from '@/lib/desktop';
import type { Engine, EngineEvent, Source } from '@/player/types';

/** Computers: the sound is made in Rust (rust/audio), the window only gives orders. */
export class DesktopEngine implements Engine {
  listen(listener: (e: EngineEvent) => void): void {
    void listen<EngineEvent>('audio', listener);
  }
  load(source: Source, positionMs: number, play: boolean): Promise<void> {
    return invoke('audio_load', { source, positionMs: Math.round(positionMs), play });
  }
  prepare(next: Source | null): Promise<void> {
    return invoke('audio_prepare', { next });
  }
  play(): void {
    void invoke('audio_play');
  }
  pause(): void {
    void invoke('audio_pause');
  }
  seek(positionMs: number): void {
    void invoke('audio_seek', { positionMs: Math.round(positionMs) });
  }
  setVolume(share: number): void {
    void invoke('audio_volume', { share });
  }
  stop(): void {
    void invoke('audio_stop');
  }
}
