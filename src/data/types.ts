// The shapes of the server's answers.
export type Region = 'eu' | 'ru';

export interface FileTrack {
  id: string; rev: number; state: 'uploading' | 'processing' | 'ready' | 'failed'; error: string; file_name: string; size: number;
  format: string; codec: string; bitrate: number; duration_ms: number; gain_db: number; has_cover: boolean;
  title: string; artist: string; album: string; album_artist: string; genre: string; year: number; track_no: number; disc_no: number;
  created_at: string; deleted: boolean;
}
export interface Playlist { id: string; rev: number; name: string; note: string; created_at: string; deleted: boolean }
export interface Wanted { title: string; artist: string; album?: string; duration_ms?: number; suggestion?: string }
export interface PlaylistItem { id: string; rev: number; playlist_id: string; ref: string; wanted?: Wanted; position: string; added_at: string; deleted: boolean }
export interface Entry { kind: 'like' | 'dislike' | 'setting' | 'theme'; key: string; rev: number; value: unknown; changed_at: string; deleted: boolean }

export type TrackFields = Partial<Pick<FileTrack, 'title' | 'artist' | 'album' | 'album_artist' | 'genre' | 'year' | 'track_no' | 'disc_no'>>;

export interface Change {
  id: string;
  op: 'track.edit' | 'track.delete' | 'track.restore' | 'playlist.put' | 'playlist.delete' | 'item.add' | 'item.move' | 'item.resolve' | 'item.delete' | 'entry.put' | 'entry.delete';
  target?: string; playlist_id?: string; ref?: string; position?: string; name?: string; note?: string;
  kind?: Entry['kind']; key?: string; value?: unknown; fields?: TrackFields;
}

export interface SyncResponse {
  rev: number; more: boolean; tracks: FileTrack[]; playlists: Playlist[]; items: PlaylistItem[]; entries: Entry[]; rejected: { id: string; error: string }[];
}

export interface Rules { offline: boolean; analyse: boolean; store: boolean; attribution: boolean }
/** A track of any catalog, ready to be shown. */
export interface Track {
  ref: string; title: string; artist: string; artist_ref?: string; album?: string; duration_ms: number; cover?: string;
  genre?: string; mood?: string; link?: string; license?: string; copyright?: string; rules: Rules;
}
export interface SearchResult { source: string; tracks: Track[]; failed: boolean }
export interface Artist { ref: string; name: string; bio?: string; image?: string; link?: string; tracks: Track[] }

/** A place where the person is signed in. */
export interface Device { id: string; name: string; platform: string; current: boolean; last_seen_at: string; can_wake?: boolean }
export interface User { id: string; email: string; name: string; lang: 'ru' | 'en'; region: Region; quota_bytes: number }
export interface Session { user: User; device_id: string; access: string; access_expires_at: string; refresh: string }
