import { Api, ApiError } from '@/data/api';
import type { Region, Session } from '@/data/types';

const answer = (status: number, body: unknown) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) }) as Response;
const session = (access: string, region: Region, life = 3600_000): Session => ({
  user: { id: 'eu_1', email: 'a@b.c', name: 'A', lang: 'ru', region, quota_bytes: 1 }, device_id: 'eu_d', access, access_expires_at: new Date(Date.now() + life).toISOString(), refresh: 'r1',
});
const moved = answer(410, { error: 'moved', details: { region: 'ru' } });

function setup(life: number, reply: (path: string, key: string | undefined) => Response) {
  const asked: string[] = [];
  const saved: (Session | null)[] = [];
  const api = new Api('eu:', { load: async () => session('a1', 'eu', life), save: async (s) => void saved.push(s) }, (async (url: string, init: RequestInit) => {
    asked.push(url);
    return reply(url, (init.headers as Record<string, string>).Authorization);
  }) as typeof fetch);
  let trips = 0;
  api.onMoved = (region) => {
    trips++;
    return `${region}:`;
  };
  return { api, asked, saved, trips: () => trips };
}

test('a device follows its account to the other region with the same key', async () => {
  const s = setup(3600_000, (url, key) => (url.startsWith('eu:') ? moved : answer(200, { key })));
  await s.api.restore();
  const [one, two] = await Promise.all([s.api.call('GET', '/me'), s.api.call('GET', '/me')]);
  expect([one, two]).toEqual([{ key: 'Bearer a1' }, { key: 'Bearer a1' }]);
  expect(s.trips()).toBe(1);
  expect(s.saved.at(-1)?.user.region).toBe('ru');
  await s.api.call('GET', '/me');
  expect(s.asked.at(-1)).toBe('ru:/me');
});

test('a device that slept through the move renews its key in the new region', async () => {
  const s = setup(-1000, (url) => (url.startsWith('eu:') ? moved : answer(200, url.endsWith('refresh') ? session('a2', 'ru') : { ok: true })));
  await s.api.restore();
  expect(await s.api.call('GET', '/me')).toEqual({ ok: true });
  expect(s.asked).toEqual(['eu:/v1/auth/refresh', 'ru:/v1/auth/refresh', 'ru:/me']);
});

test('two servers that point at each other do not keep the device running in circles', async () => {
  const s = setup(3600_000, () => moved);
  await s.api.restore();
  await expect(s.api.call('GET', '/me')).rejects.toEqual(new ApiError('moved', 410));
  expect(s.asked).toHaveLength(2);
});
