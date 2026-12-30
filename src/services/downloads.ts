import type { Api } from '@/data/api';
import type { Db } from '@/data/db.types';
import type { LibraryState } from '@/data/state';
import type { Files } from '@/services/files.types';

export interface Saved { path: string; size: number }
/** What is kept for offline: "likes", "list:<playlist>", "album:<artist>\n<album>" or "track:<ref>". */
export type Pin = string;

export const albumPin = (artist: string, album: string): Pin => `album:${artist}\n${album}`;

/** The tracks behind a pin, so that new tracks of a saved playlist come by themselves. */
export function refsOf(pin: Pin, s: LibraryState): string[] {
  const at = pin.indexOf(':');
  const [kind, id] = at < 0 ? [pin, ''] : [pin.slice(0, at), pin.slice(at + 1)];
  if (kind === 'likes') return [...s.entries.values()].filter((e) => e.kind === 'like' && !e.deleted).map((e) => e.key);
  if (kind === 'list') return s.playlists.has(id) ? [...s.items.values()].filter((i) => i.playlist_id === id && !i.deleted && i.ref).map((i) => i.ref) : [];
  if (kind === 'album') return [...s.tracks.values()].filter((t) => !t.deleted && albumPin(t.album_artist || t.artist, t.album) === pin).map((t) => `lib:${t.id}`);
  return [id];
}

export class Downloads {
  saved = new Map<string, Saved>();
  pins = new Set<Pin>();
  failed = new Map<string, string>();
  current: string | null = null;
  onChange: () => void = () => {};
  private busy = false;
  private stopped = false;

  constructor(private api: Api, private db: Db, private files: Files, private state: () => LibraryState, private allowed: (ref: string) => boolean, private quality: () => string) {}

  async load(): Promise<void> {
    this.saved = new Map(await this.db.load<Saved>('downloads'));
    this.pins = new Set(new Map(await this.db.load<Pin[]>('meta')).get('pins') ?? []);
  }

  async setPin(pin: Pin, on: boolean): Promise<void> {
    if (on) this.pins.add(pin);
    else this.pins.delete(pin);
    this.failed.clear();
    await this.db.write([{ table: 'meta', id: 'pins', value: [...this.pins] }]);
    this.onChange();
    await this.run();
  }

  wanted(): Set<string> {
    const s = this.state();
    const out = new Set<string>();
    for (const pin of this.pins) for (const ref of refsOf(pin, s)) if (this.allowed(ref) && !(ref.startsWith('lib:') && s.tracks.get(ref.slice(4))?.state !== 'ready')) out.add(ref);
    return out;
  }

  /** Brings the saved files in line with the pins. Safe to call at any moment. */
  async run(): Promise<void> {
    if (this.busy || !this.files.canDownload) return;
    this.busy = true;
    this.stopped = false;
    try {
      for (;;) {
        const wanted = this.wanted();
        for (const [ref, file] of this.saved) {
          if (wanted.has(ref)) continue;
          await this.files.remove(file.path);
          this.saved.delete(ref);
          await this.db.write([{ table: 'downloads', id: ref, value: null }]);
        }
        const ref = [...wanted].find((r) => !this.saved.has(r) && !this.failed.has(r));
        if (!ref || this.stopped) break;
        this.current = ref;
        this.onChange();
        try {
          const link = await this.api.call<{ url: string }>('GET', `/v1/stream/${encodeURIComponent(ref)}?quality=${this.quality()}&download=1`);
          const file = await this.files.download(ref, link.url, () => {});
          this.saved.set(ref, file);
          await this.db.write([{ table: 'downloads', id: ref, value: file }]);
        } catch (e) {
          this.failed.set(ref, e instanceof Error ? e.message : String(e));
          if (this.failed.size > 3) break; // no network: the next sync tries again
        }
      }
    } finally {
      this.busy = false;
      this.current = null;
      this.onChange();
    }
  }

  retry(): void {
    this.failed.clear();
    void this.run();
  }

  get bytes(): number {
    return [...this.saved.values()].reduce((sum, f) => sum + f.size, 0);
  }

  /** Leaves no music on the device, when the person signs out. */
  async forget(): Promise<void> {
    this.stopped = true;
    this.saved.clear();
    this.pins.clear();
    await this.files.clear();
    this.onChange();
  }
}
