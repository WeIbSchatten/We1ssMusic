import { type AudioPlaylist, type AudioSource, createAudioPlaylist, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';

import { loudness } from '@/player/loudness';
import type { Engine, EngineEvent, Source } from '@/player/types';

const toSource = (s: Source): AudioSource => ({ uri: s.url, name: s.title });

/**
 * Phones. The system player holds the current track and the next one, so it moves on without a gap and the
 * lock screen's "next" works while the app sleeps; what happened is told when the script wakes up.
 */
class PhoneEngine implements Engine {
  private list: AudioPlaylist | null = null;
  private now: Source | null = null;
  private next: Source | null = null;
  private volume = 1;
  private tell: (e: EngineEvent) => void = () => {};
  private generation = 0;

  listen(listener: (e: EngineEvent) => void): void {
    this.tell = listener;
  }

  async load(source: Source, positionMs: number, play: boolean): Promise<void> {
    const generation = ++this.generation;
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
    if (generation !== this.generation) return;
    this.drop();
    this.now = source;
    const list = createAudioPlaylist({ sources: [toSource(source)], updateInterval: 1000, loop: 'none' });
    this.list = list;
    list.addListener('trackChanged', ({ currentIndex }) => {
      if (this.list !== list || currentIndex !== 1 || !this.next) return;
      this.now = this.next;
      this.next = null;
      list.remove(0);
      this.level();
      this.show();
      this.tell({ type: 'advanced', qid: this.now.qid });
    });
    list.addListener('playlistStatusUpdate', (s) => {
      if (this.list !== list || !this.now) return;
      const { qid } = this.now;
      if (s.didJustFinish && !this.next) this.tell({ type: 'ended', qid });
      else this.tell({ type: 'status', qid, positionMs: s.currentTime * 1000, playing: s.playing, buffering: s.isBuffering || !s.isLoaded });
    });
    this.level();
    this.show();
    if (positionMs > 500) await list.seekTo(positionMs / 1000).catch(() => {});
    if (play && this.list === list) list.play();
  }

  async prepare(next: Source | null): Promise<void> {
    if (!this.list || this.next?.qid === next?.qid) return;
    if (this.next) this.list.remove(1);
    this.next = next;
    if (next) this.list.add(toSource(next));
    this.show();
  }

  play(): void {
    this.list?.play();
  }
  pause(): void {
    this.list?.pause();
  }
  seek(positionMs: number): void {
    void this.list?.seekTo(positionMs / 1000);
  }
  setVolume(share: number): void {
    this.volume = share;
    this.level();
  }
  stop(): void {
    this.generation++;
    this.drop();
  }

  private level(): void {
    if (this.list && this.now) this.list.volume = loudness(this.volume, this.now.gainDb);
  }

  private show(): void {
    if (!this.list || !this.now) return;
    const { title, artist, album, artwork } = this.now;
    this.list.setActiveForLockScreen(
      true,
      { title, artist, albumTitle: album, artworkUrl: artwork ?? undefined },
      { showNextTrack: true, showPreviousTrack: true, showSeekForward: false, showSeekBackward: false },
    );
  }

  private drop(): void {
    const { list } = this;
    this.list = this.now = this.next = null;
    if (!list) return;
    list.pause();
    if (Platform.OS === 'ios') list.clearLockScreenControls();
    list.destroy();
  }
}

export const makeEngine = (): Engine => new PhoneEngine();
