import type { Change, Entry, FileTrack, Playlist, PlaylistItem } from '@/data/types';

/** Everything synced, by id. Entries are keyed by "kind key". */
export interface LibraryState {
  tracks: Map<string, FileTrack>;
  playlists: Map<string, Playlist>;
  items: Map<string, PlaylistItem>;
  entries: Map<string, Entry>;
}

export const emptyState = (): LibraryState => ({ tracks: new Map(), playlists: new Map(), items: new Map(), entries: new Map() });
export const copyState = (s: LibraryState): LibraryState => ({
  tracks: new Map(s.tracks), playlists: new Map(s.playlists), items: new Map(s.items), entries: new Map(s.entries),
});
export const entryKey = (kind: string, key: string) => `${kind} ${key}`;

/**
 * Does to the local copy what the server will do with the change (internal/library/sync.go), so a press
 * shows at once and works offline. Changes that the server would refuse do nothing here either.
 */
export function applyChange(s: LibraryState, c: Change, now = new Date().toISOString()): void {
  const track = s.tracks.get(c.target ?? '');
  const item = s.items.get(c.target ?? '');
  const list = s.playlists.get(c.target ?? '');
  switch (c.op) {
    case 'track.edit':
      if (track && !track.deleted) s.tracks.set(track.id, { ...track, ...c.fields });
      break;
    case 'track.delete':
      if (track) s.tracks.set(track.id, { ...track, deleted: true });
      break;
    case 'track.restore':
      if (track) s.tracks.set(track.id, { ...track, deleted: false });
      break;
    case 'playlist.put':
      if (list?.deleted) break;
      s.playlists.set(c.target!, { id: c.target!, rev: list?.rev ?? 0, name: c.name ?? '', note: c.note ?? '', created_at: list?.created_at ?? now, deleted: false });
      break;
    case 'playlist.delete':
      if (list) s.playlists.set(list.id, { ...list, deleted: true });
      break;
    case 'item.add': {
      const into = s.playlists.get(c.playlist_id ?? '');
      if (into && !into.deleted && !item) {
        s.items.set(c.target!, { id: c.target!, rev: 0, playlist_id: into.id, ref: c.ref!, position: c.position!, added_at: now, deleted: false });
      }
      break;
    }
    case 'item.move':
      if (item && !item.deleted) s.items.set(item.id, { ...item, position: c.position! });
      break;
    case 'item.resolve':
      if (item && !item.deleted) s.items.set(item.id, { ...item, ref: c.ref! });
      break;
    case 'item.delete':
      if (item) s.items.set(item.id, { ...item, deleted: true });
      break;
    case 'entry.put':
    case 'entry.delete': {
      const id = entryKey(c.kind!, c.key!);
      const deleted = c.op === 'entry.delete';
      s.entries.set(id, { kind: c.kind!, key: c.key!, rev: s.entries.get(id)?.rev ?? 0, value: deleted ? null : (c.value ?? null), changed_at: now, deleted });
      const opposite = deleted ? '' : c.kind === 'like' ? 'dislike' : c.kind === 'dislike' ? 'like' : '';
      const other = s.entries.get(entryKey(opposite, c.key!));
      if (opposite && other) s.entries.set(entryKey(opposite, c.key!), { ...other, deleted: true });
      break;
    }
  }
}
