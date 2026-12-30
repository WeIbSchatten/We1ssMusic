import { createHash } from 'node:crypto';

import type { Api } from '@/data/api';
import type { Picked } from '@/services/files.types';
import { Uploads } from '@/services/upload';

const PART = 8 << 20;

function setup(size: number) {
  const data = new Uint8Array(size).map((_, i) => (i * 7) % 251);
  const file: Picked = { name: 'Song.FLAC', size, read: async (a, b) => data.slice(a, b) };
  const stored = new Map<number, Uint8Array>();
  const calls: string[] = [];
  let hash = '';
  let fail = 0;
  const api = {
    call: async (_: string, path: string, body?: { sha256: string }) => {
      calls.push(path);
      if (path !== '/v1/uploads') return undefined;
      hash = body!.sha256;
      const all = Array.from({ length: Math.ceil(size / PART) }, (_, i) => i + 1);
      return { track_id: 't', state: 'uploading', part_size: PART, parts: all.filter((n) => !stored.has(n)).map((number) => ({ number, url: `${number}` })) };
    },
  } as unknown as Api;
  const http = (async (url: string, init: { body: Uint8Array }) => {
    if (fail-- > 0) throw new TypeError('network');
    stored.set(Number(url), init.body);
    return { ok: true };
  }) as unknown as typeof fetch;
  const up = new Uploads(api, http, async () => {});
  const finished = new Promise<void>((resolve) => (up.onChange = () => up.list.every((u) => u.state === 'done' || u.state === 'failed') && resolve()));
  return { up, file, data, stored, calls, hash: () => hash, break: (n: number) => (fail = n), finished };
}

test('a file arrives whole, also when the network breaks on the way', async () => {
  const t = setup(20 << 20);
  t.break(2);
  t.up.add([t.file]);
  await t.finished;
  expect(t.up.list[0]).toMatchObject({ state: 'done' });
  expect(Buffer.concat([1, 2, 3].map((n) => t.stored.get(n)!)).equals(Buffer.from(t.data))).toBe(true);
  expect(t.hash()).toBe(createHash('sha256').update(t.data).digest('hex'));
  expect(t.calls[t.calls.length - 1]).toBe('/v1/uploads/t/finish');
}, 30_000);

test('gives up after five tries and says why; other formats are not sent at all', async () => {
  const t = setup(1000);
  t.break(100);
  t.up.add([t.file, { ...t.file, name: 'photo.jpg' }]);
  await t.finished;
  expect(t.up.list.map((u) => [u.state, u.error])).toEqual([['failed', 'offline'], ['failed', 'unsupported_format']]);
  expect(t.calls).toHaveLength(5);
});
