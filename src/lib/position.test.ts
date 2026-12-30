import { newId } from '@/lib/ids';
import { between, spread } from '@/lib/position';

test('a new position always fits, also after thousands of moves to one place', () => {
  let low = '';
  let high = '';
  for (let i = 0; i < 3000; i++) {
    const p = between(low, high);
    expect(p > low && (high === '' || p < high)).toBe(true);
    expect(p).toMatch(/^[0-9A-Za-z]+$/);
    if (i % 3) high = p;
    else low = p;
  }
});

test('random insertions keep the order', () => {
  const list = [between('', '')];
  for (let i = 0; i < 2000; i++) {
    const at = Math.floor(Math.random() * (list.length + 1));
    list.splice(at, 0, between(list[at - 1] ?? '', list[at] ?? ''));
  }
  expect([...list].sort((a, b) => (a < b ? -1 : 1))).toEqual(list);
  expect(new Set(list).size).toBe(list.length);
});

test('it fits between what the transfer made', () => {
  const p = between('00000V', '00001V');
  expect(p > '00000V' && p < '00001V').toBe(true);
  const many = spread('00000V', '00001V', 500);
  expect(many).toHaveLength(500);
  expect([...many].sort((a, b) => (a < b ? -1 : 1))).toEqual(many);
  expect(Math.max(...many.map((m) => m.length))).toBeLessThan(10);
});

test('identifiers look like the server expects and sort by time', () => {
  const a = newId('eu', 1_700_000_000_000);
  const b = newId('eu', 1_700_000_001_000);
  expect(a).toMatch(/^eu_[0-9a-z]{26}$/);
  expect(a < b).toBe(true);
  expect(newId('ru')).not.toBe(newId('ru'));
});
