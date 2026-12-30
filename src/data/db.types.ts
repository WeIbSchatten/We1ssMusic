export type Table = 'tracks' | 'playlists' | 'items' | 'entries' | 'pending' | 'meta' | 'plays' | 'downloads' | 'names';
export const TABLES: Table[] = ['tracks', 'playlists', 'items', 'entries', 'pending', 'meta', 'plays', 'downloads', 'names'];
export interface Write { table: Table; id: string; value: unknown | null } // null removes the row

/** A small store of JSON rows. Every batch is written whole or not at all. */
export interface Db {
  load<T>(table: Table): Promise<[string, T][]>;
  write(batch: Write[]): Promise<void>;
  clear(): Promise<void>;
}
