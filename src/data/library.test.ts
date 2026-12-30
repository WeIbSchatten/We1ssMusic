import { Api, ApiError } from '@/data/api';
import type { Db, Table, Write } from '@/data/db.types';
import { Library } from '@/data/library';
import { emptyState, entryKey } from '@/data/state';
import type { Change, Entry, Session, SyncResponse } from '@/data/types';

class Memory implements Db {
  rows = new Map<string, Map<string, unknown>>();
  async load<T>(t: Table) {
    return [...(this.rows.get(t) ?? new Map())].sort(([a], [b]) => (a < b ? -1 : 1)) as [string, T][];
  }
  async write(batch: Write[]) {
    for (const w of batch) {
      const table = this.rows.get(w.table) ?? new Map();
      this.rows.set(w.table, table);
      if (w.value === null) table.delete(w.id);
      else table.set(w.id, JSON.parse(JSON.stringify(w.value)));
    }
  }
  async clear() {
    this.rows.clear();
  }
}

/** Likes only, enough to talk to the library as the real server does. */
class Server {
  rev = 0;
  entries = new Map<string, Entry>();
  seen = new Set<string>();
  down = false;
  losesAnswers = false;
  send = async ({ since, changes }: { since: number; changes: Change[] }): Promise<SyncResponse> => {
    if (this.down) throw new ApiError('offline', 0);
    const rejected: SyncResponse['rejected'] = [];
    for (const c of changes) {
      if (this.seen.has(c.id)) continue;
      this.seen.add(c.id);
      if (c.key === 'bad') rejected.push({ id: c.id, error: 'bad_request' });
      else this.entries.set(entryKey(c.kind!, c.key!), { kind: c.kind!, key: c.key!, rev: ++this.rev, value: null, changed_at: '', deleted: c.op === 'entry.delete' });
    }
    if (this.losesAnswers) throw new ApiError('offline', 0);
    const news = [...this.entries.values()].filter((e) => e.rev > since).sort((a, b) => a.rev - b.rev);
    const page = news.slice(0, 3);
    const more = news.length > 3;
    return { rev: more ? page[2]!.rev : this.rev, more, tracks: [], playlists: [], items: [], entries: page, rejected };
  };
}

let n = 0;
const make = (db: Db, server: Server) => new Library(db, server.send, () => `c${n++}`);
const like = (key: string) => ({ op: 'entry.put', kind: 'like', key }) as const;
const liked = (l: Library) => [...l.state.entries.values()].filter((e) => e.kind === 'like' && !e.deleted).map((e) => e.key).sort();

test('works offline, survives a restart and then reaches the other device', async () => {
  const server = new Server();
  server.down = true;
  const db = new Memory();
  const phone = make(db, server);
  await phone.load();
  phone.change(like('a'), like('b'));
  expect(liked(phone)).toEqual(['a', 'b']);
  await expect(phone.sync()).rejects.toThrow('offline');
  await phone.saved();

  const restarted = make(db, server);
  await restarted.load();
  expect(liked(restarted)).toEqual(['a', 'b']);
  expect(restarted.waiting).toBe(2);
  server.down = false;
  await restarted.sync();
  expect(restarted.waiting).toBe(0);

  const pc = make(new Memory(), server);
  await pc.load();
  await pc.sync();
  expect(liked(pc)).toEqual(['a', 'b']);
});

test('a lost answer does not repeat a change', async () => {
  const server = new Server();
  const phone = make(new Memory(), server);
  const pc = make(new Memory(), server);
  phone.change(like('a'));
  server.losesAnswers = true;
  await expect(phone.sync()).rejects.toThrow();
  server.losesAnswers = false;
  await pc.sync();
  pc.change({ op: 'entry.delete', kind: 'like', key: 'a' });
  await pc.sync();
  await phone.sync();
  expect(liked(phone)).toEqual([]);
});

test('presses during a sync are neither lost nor undone', async () => {
  const server = new Server();
  const phone = make(new Memory(), server);
  phone.change(like('a'));
  const running = phone.sync();
  phone.change(like('b'));
  void phone.sync();
  await running;
  expect(liked(phone)).toEqual(['a', 'b']);
  expect(server.entries.size).toBe(2);
});

test('long news come in pages; refused changes disappear and are reported', async () => {
  const server = new Server();
  const pc = make(new Memory(), server);
  pc.change(...Array.from({ length: 10 }, (_, i) => like(`k${i}`)));
  await pc.sync();
  const phone = make(new Memory(), server);
  const refused: string[] = [];
  phone.onRejected = (list) => refused.push(...list.map((r) => r.error));
  phone.change(like('bad'));
  await phone.sync();
  expect(liked(phone)).toHaveLength(10);
  expect(refused).toEqual(['bad_request']);
});

test('like and dislike exclude each other at once', () => {
  const phone = make(new Memory(), new Server());
  phone.change(like('a'));
  phone.change({ op: 'entry.put', kind: 'dislike', key: 'a' });
  expect(liked(phone)).toEqual([]);
  expect(emptyState().entries.size).toBe(0);
});

const session = (access: string, left: number): Session => ({
  user: { id: 'eu_1', email: 'a@b.c', name: 'A', lang: 'ru', region: 'eu', quota_bytes: 1 }, device_id: 'd', access, refresh: `r-${access}`, access_expires_at: new Date(Date.now() + left).toISOString(),
});

test('many requests renew the keys once, and a lost connection does not sign out', async () => {
  let renewals = 0;
  let down = true;
  let out = 0;
  const http = (async (url: string, init: RequestInit) => {
    if (down) throw new TypeError('network');
    if (url.endsWith('/refresh')) {
      renewals++;
      return new Response(JSON.stringify(session('new', 3600_000)));
    }
    return new Response(JSON.stringify((init.headers as Record<string, string>).Authorization));
  }) as unknown as typeof fetch;
  const saved: (Session | null)[] = [];
  const api = new Api('', { load: async () => session('old', -1), save: async (s) => void saved.push(s) }, http);
  api.onSignedOut = () => out++;
  await api.restore();
  await expect(api.call('GET', '/x')).rejects.toMatchObject({ code: 'offline' });
  expect(api.session).not.toBeNull();
  down = false;
  const answers = await Promise.all([1, 2, 3].map(() => api.call<string>('GET', '/x')));
  expect(answers).toEqual(['Bearer new', 'Bearer new', 'Bearer new']);
  expect([renewals, out, saved.length]).toEqual([1, 0, 1]);
});

test('a refused key signs out', async () => {
  let out = 0;
  const http = (async () => new Response('{"error":"unauthorized"}', { status: 401 })) as unknown as typeof fetch;
  const api = new Api('', { load: async () => session('old', 3600_000), save: async () => {} }, http);
  api.onSignedOut = () => out++;
  await api.restore();
  await expect(api.call('GET', '/x')).rejects.toMatchObject({ status: 401 });
  expect([api.session, out]).toEqual([null, 1]);
});
