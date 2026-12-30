import { BUILTIN, lookOf, problems, repaired } from '@/theme/builtin';
import { contrast, fromHsl, on, toHsl } from '@/theme/color';
import { type Theme, parseTheme } from '@/theme/schema';
import { packTheme, unpackTheme } from '@/theme/share';

const all = Object.values(BUILTIN);

test('built-in themes are valid and easy to read', () => {
  for (const t of all) {
    expect(parseTheme(t)).toEqual(t);
    expect(problems(t)).toEqual([]);
    const { c } = lookOf(t);
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThan(3.5);
    expect(contrast(c.accentText, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.danger, c.surface)).toBeGreaterThanOrEqual(4.5);
  }
  expect(BUILTIN.amoled.colors.background).toBe('#000000');
});

test('a theme survives the way through a link', () => {
  const mine: Theme = { ...BUILTIN.dark, name: 'Ночь над Невой 🌊', radius: 28 };
  const code = packTheme(mine);
  expect(code).toMatch(/^[\w-]+$/);
  expect(code.length).toBeLessThan(120);
  expect(unpackTheme(code)).toEqual(mine);
});

test('broken and hostile themes are refused', () => {
  const good = BUILTIN.dark;
  const bad: unknown[] = [
    null, [], 'x', { ...good, css: 'body{}' }, { ...good, v: 2 }, { ...good, base: 'evil' }, { ...good, radius: 1.5 }, { ...good, radius: 99 },
    { ...good, name: '  ' }, { ...good, name: 'a\u202Eb' }, { ...good, name: 'x'.repeat(41) },
    { ...good, colors: { ...good.colors, accent: 'url(http://x)' } }, { ...good, colors: { ...good.colors, extra: '#ffffff' } },
  ];
  for (const t of bad) expect(parseTheme(t)).toBeNull();
  for (const code of ['', 'AAAA', '!!!', packTheme(good).slice(0, 20), 'A'.repeat(5000), 'Ag' + packTheme(good).slice(2)]) expect(unpackTheme(code)).toBeNull();
});

test('unreadable colours are noticed and repaired', () => {
  const grey: Theme = { ...BUILTIN.dark, colors: { ...BUILTIN.dark.colors, text: '#1a2030', muted: '#101828' } };
  expect(problems(grey).length).toBeGreaterThan(2);
  expect(problems(repaired(grey))).toEqual([]);
  expect(on('#ffee00')).toBe('#05080f');
});

test('colour models agree', () => {
  for (const hex of ['#3d7eff', '#000000', '#ffffff', '#808080', '#c02060']) expect(fromHsl(...toHsl(hex))).toBe(hex);
});
