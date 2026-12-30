import type { Api } from '@/data/api';
import type { Db } from '@/data/db.types';
import { emptyState, entryKey } from '@/data/state';
import { Downloads } from '@/services/downloads';
import type { Files } from '@/services/files.types';

function setup() {
  const state = emptyState();
  const disk = new Set<string>();
  const asked: string[] = [];
  const api = { call: async (_: string, path: string) => (asked.push(path), { url: path }) } as unknown as Api;
  const files = {
    canDownload: true, download: async (id: string) => (disk.add(id), { path: id, size: 10 }), remove: async (p: string) => void disk.delete(p), clear: async () => disk.clear(),
  } as unknown as Files;
  const db = { load: async () => [], write: async () => {} } as unknown as Db;
  const d = new Downloads(api, db, files, () => state, (ref) => !ref.startsWith('audius:'), () => 'high');
  const like = (ref: string, deleted = false) => state.entries.set(entryKey('like', ref), { kind: 'like', key: ref, rev: 1, value: null, changed_at: '', deleted });
  const file = (id: string, ready = true) => state.tracks.set(id, { id, state: ready ? 'ready' : 'processing', deleted: false, artist: 'A', album_artist: '', album: 'B' } as never);
  return { state, disk, d, like, file, asked };
}

test('keeps exactly what is pinned and allowed', async () => {
  const t = setup();
  t.file('1');
  t.file('2', false);
  ['lib:1', 'lib:2', 'audius:x', 'artist:y'].forEach((r) => t.like(r));
  await t.d.setPin('likes', true);
  expect([...t.disk].sort()).toEqual(['artist:y', 'lib:1']);
  t.file('2');
  t.like('artist:y', true);
  await t.d.run();
  expect([...t.disk].sort()).toEqual(['lib:1', 'lib:2']);
  expect(t.asked.every((p) => p.includes('download=1') && !p.includes('audius'))).toBe(true);
  await t.d.setPin('album:A\nB', true);
  await t.d.setPin('likes', false);
  expect([...t.disk].sort()).toEqual(['lib:1', 'lib:2']);
  await t.d.forget();
  expect(t.disk.size + t.d.saved.size).toBe(0);
});
