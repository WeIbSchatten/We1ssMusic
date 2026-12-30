import { type Db, TABLES, type Table, type Write } from '@/data/db.types';

function done(request: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    request.oncomplete = () => resolve();
    request.onabort = request.onerror = () => reject(request.error ?? new Error('storage'));
  });
}

export async function openDb(): Promise<Db> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('we1ssmusic', 1);
    open.onupgradeneeded = () => TABLES.forEach((t) => open.result.createObjectStore(t));
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return {
    async load<T>(table: Table) {
      const tx = db.transaction(table, 'readonly');
      const keys = tx.objectStore(table).getAllKeys();
      const values = tx.objectStore(table).getAll();
      await done(tx);
      return keys.result.map((key, i): [string, T] => [String(key), values.result[i] as T]);
    },
    async write(batch: Write[]) {
      if (batch.length === 0) return;
      const tx = db.transaction([...new Set(batch.map((w) => w.table))], 'readwrite');
      for (const w of batch) {
        if (w.value === null) tx.objectStore(w.table).delete(w.id);
        else tx.objectStore(w.table).put(w.value, w.id);
      }
      await done(tx);
    },
    async clear() {
      const tx = db.transaction(TABLES, 'readwrite');
      TABLES.forEach((t) => tx.objectStore(t).clear());
      await done(tx);
    },
  };
}
