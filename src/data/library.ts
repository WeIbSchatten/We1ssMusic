import type { Db, Write } from '@/data/db.types';
import { type LibraryState, applyChange, copyState, emptyState, entryKey } from '@/data/state';
import type { Change, SyncResponse } from '@/data/types';

const BATCH = 200;
type Send = (body: { since: number; changes: Change[] }) => Promise<SyncResponse>;

/**
 * The person's library on this device. `server` is what the server said last, `pending` is what was done
 * here since; the screens see one on top of the other.
 */
export class Library {
  state: LibraryState = emptyState();
  rev = 0;
  /** Changes the server refused, for a message to the person. */
  onRejected: (list: { change: Change; error: string }[]) => void = () => {};

  private server = emptyState();
  private pending: Change[] = [];
  private listeners = new Set<() => void>();
  private counter = 0;
  private running: Promise<void> | null = null;
  private again = false;
  private saving: Promise<void> = Promise.resolve();

  constructor(private db: Db, private send: Send, private newId: () => string) {}

  async load(): Promise<void> {
    const [tracks, playlists, items, entries, pending, meta] = await Promise.all([
      this.db.load('tracks'), this.db.load('playlists'), this.db.load('items'), this.db.load('entries'),
      this.db.load<Change>('pending'), this.db.load<number>('meta'),
    ]);
    this.server = { tracks: new Map(tracks), playlists: new Map(playlists), items: new Map(items), entries: new Map(entries) } as LibraryState;
    this.pending = pending.map(([, change]) => change);
    this.counter = pending.length ? Number(pending[pending.length - 1]![0]) + 1 : 0;
    this.order = new Map(pending.map(([key, change]) => [change.id, key]));
    this.rev = new Map(meta).get('rev') ?? 0;
    this.rebuild();
  }

  private order = new Map<string, string>(); // change id → row id, so rows come back in the order of presses

  get waiting(): number {
    return this.pending.length;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Does something at once, remembers it and lets the caller sync when it can. */
  change(...list: Omit<Change, 'id'>[]): void {
    const next = copyState(this.state);
    const writes: Write[] = [];
    for (const one of list) {
      const change = { ...one, id: this.newId() } as Change;
      applyChange(next, change);
      this.pending.push(change);
      const row = String(this.counter++).padStart(12, '0');
      this.order.set(change.id, row);
      writes.push({ table: 'pending', id: row, value: change });
    }
    this.state = next;
    this.save(writes);
    this.tell();
  }

  /** Sends what is waiting and takes what is new. Calls made meanwhile join the next round. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.rounds().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async rounds(): Promise<void> {
    for (let more = true; more; ) {
      this.again = false;
      const sent = this.pending.slice(0, BATCH);
      const answer = await this.send({ since: this.rev, changes: sent });
      this.take(answer, sent);
      more = answer.more || this.pending.length > 0 || this.again;
    }
  }

  private take(answer: SyncResponse, sent: Change[]): void {
    const writes: Write[] = [];
    const server = copyState(this.server);
    const put = <T extends { deleted: boolean }>(table: 'tracks' | 'playlists' | 'items' | 'entries', id: string, row: T) => {
      // Deleted tracks stay for the trash; other deleted rows are of no use here.
      const gone = row.deleted && table !== 'tracks';
      if (gone) server[table].delete(id);
      else (server[table] as Map<string, unknown>).set(id, row);
      writes.push({ table, id, value: gone ? null : row });
    };
    answer.tracks.forEach((r) => put('tracks', r.id, r));
    answer.playlists.forEach((r) => put('playlists', r.id, r));
    answer.items.forEach((r) => put('items', r.id, r));
    answer.entries.forEach((r) => put('entries', entryKey(r.kind, r.key), r));
    const done = new Set(sent.map((c) => c.id));
    this.pending = this.pending.filter((c) => !done.has(c.id));
    for (const change of sent) {
      const row = this.order.get(change.id);
      this.order.delete(change.id);
      if (row) writes.push({ table: 'pending', id: row, value: null });
    }
    this.server = server;
    this.rev = answer.rev;
    writes.push({ table: 'meta', id: 'rev', value: answer.rev });
    this.save(writes);
    this.rebuild();
    const refused = answer.rejected.map((r) => ({ change: sent.find((c) => c.id === r.id)!, error: r.error })).filter((r) => r.change);
    if (refused.length) this.onRejected(refused);
  }

  private rebuild(): void {
    const next = copyState(this.server);
    this.pending.forEach((c) => applyChange(next, c));
    this.state = next;
    this.tell();
  }

  private save(writes: Write[]): void {
    // Batches go one after another. The library lives in memory, so a full disk does not stop the music.
    this.saving = this.saving.then(() => this.db.write(writes)).catch((e) => console.warn('library was not saved', e));
  }

  /** For tests and for leaving: resolves when everything is on disk. */
  saved(): Promise<void> {
    return this.saving;
  }

  private tell(): void {
    this.listeners.forEach((l) => l());
  }
}
