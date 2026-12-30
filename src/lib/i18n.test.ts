import { texts, translate } from '@/lib/i18n';

test('both languages use the same values, and no text is empty', () => {
  const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
  for (const key of Object.keys(texts.ru) as (keyof typeof texts.ru)[]) {
    expect([key, holes(texts.en[key])]).toEqual([key, holes(texts.ru[key])]);
    expect(texts.en[key] && texts.ru[key]).toBeTruthy();
  }
  expect(translate('ru', 'used', { used: '1 ГБ', total: '5 ГБ' })).toBe('1 ГБ из 5 ГБ');
});
