import * as SQLite from 'expo-sqlite';

import type { Db, Table, Write } from '@/data/db.types';

export async function openDb(): Promise<Db> {
  const db = await SQLite.openDatabaseAsync('library.db');
  await db.execAsync(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS rows (tab TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (tab, id)) WITHOUT ROWID;`);
  return {
    async load<T>(table: Table) {
      const rows = await db.getAllAsync<{ id: string; value: string }>('SELECT id, value FROM rows WHERE tab = ? ORDER BY id', table);
      return rows.map((r): [string, T] => [r.id, JSON.parse(r.value) as T]);
    },
    async write(batch: Write[]) {
      if (batch.length === 0) return;
      await db.withExclusiveTransactionAsync(async (tx) => {
        const put = await tx.prepareAsync('INSERT OR REPLACE INTO rows (tab, id, value) VALUES (?, ?, ?)');
        const drop = await tx.prepareAsync('DELETE FROM rows WHERE tab = ? AND id = ?');
        try {
          for (const w of batch) {
            if (w.value === null) await drop.executeAsync(w.table, w.id);
            else await put.executeAsync(w.table, w.id, JSON.stringify(w.value));
          }
        } finally {
          await put.finalizeAsync();
          await drop.finalizeAsync();
        }
      });
    },
    async clear() {
      await db.execAsync('DELETE FROM rows');
    },
  };
}
