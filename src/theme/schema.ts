// A theme is data and nothing else. The server checks gallery themes by the same rules (internal/studio/share.go).
export const COLOR_NAMES = ['background', 'surface', 'elevated', 'text', 'muted', 'accent', 'accent2'] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
export type Base = 'light' | 'dark' | 'amoled';
export const BASES: Base[] = ['light', 'dark', 'amoled'];
export const MAX_RADIUS = 28;
export const MAX_NAME = 40;

export interface Theme {
  v: 1;
  name: string;
  base: Base;
  colors: Record<ColorName, string>;
  radius: number;
}

const HEX = /^#[0-9a-f]{6}$/;

/** Reads a theme from anybody. Returns null unless every field is known and valid. */
export function parseTheme(input: unknown): Theme | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const t = input as Record<string, unknown>;
  if (Object.keys(t).sort().join() !== 'base,colors,name,radius,v' || t.v !== 1) return null;
  if (typeof t.name !== 'string' || typeof t.radius !== 'number' || !BASES.includes(t.base as Base)) return null;
  const name = t.name.trim();
  if (name === '' || [...name].length > MAX_NAME || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) return null;
  if (!Number.isInteger(t.radius) || t.radius < 0 || t.radius > MAX_RADIUS) return null;
  if (typeof t.colors !== 'object' || t.colors === null) return null;
  const given = t.colors as Record<string, unknown>;
  if (Object.keys(given).length !== COLOR_NAMES.length) return null;
  const colors = {} as Record<ColorName, string>;
  for (const key of COLOR_NAMES) {
    const value = given[key];
    if (typeof value !== 'string' || !HEX.test(value)) return null;
    colors[key] = value;
  }
  return { v: 1, name, base: t.base as Base, colors, radius: t.radius };
}
