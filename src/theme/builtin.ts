import { alpha, contrast, mix, on, readable } from '@/theme/color';
import type { Base, ColorName, Theme } from '@/theme/schema';

// Blue leads, white supports. On light paper a deep navy plays the part of white.
export const BUILTIN: Record<Base, Theme> = {
  dark: {
    v: 1, name: 'Dark', base: 'dark', radius: 14,
    colors: { background: '#070b14', surface: '#0f1626', elevated: '#18223a', text: '#f3f6fc', muted: '#93a1bd', accent: '#3d7eff', accent2: '#ffffff' },
  },
  amoled: {
    v: 1, name: 'AMOLED', base: 'amoled', radius: 14,
    colors: { background: '#000000', surface: '#0a0e17', elevated: '#131a29', text: '#f5f8ff', muted: '#8f9db9', accent: '#4a88ff', accent2: '#ffffff' },
  },
  light: {
    v: 1, name: 'Light', base: 'light', radius: 14,
    colors: { background: '#f4f7fd', surface: '#ffffff', elevated: '#e8eefa', text: '#0b1530', muted: '#55637f', accent: '#1a5cf0', accent2: '#0f2a66' },
  },
};

/** What the screens use: the theme's colours and those that follow from them. */
export interface Look {
  theme: Theme;
  dark: boolean;
  radius: number;
  c: Record<ColorName, string> & {
    onAccent: string;
    onAccent2: string;
    accentText: string; // the accent as a text colour
    accentSoft: string;
    line: string;
    hover: string;
    danger: string;
    good: string;
    scrim: string;
  };
}

export function lookOf(theme: Theme): Look {
  const { colors } = theme;
  const dark = contrast(colors.background, '#ffffff') > contrast(colors.background, '#000000');
  return {
    theme, dark, radius: theme.radius,
    c: {
      ...colors,
      onAccent: on(colors.accent),
      onAccent2: on(colors.accent2),
      accentText: readable(colors.accent, colors.surface),
      accentSoft: alpha(colors.accent, dark ? 0.2 : 0.12),
      line: alpha(colors.text, dark ? 0.09 : 0.1),
      hover: alpha(colors.text, dark ? 0.07 : 0.05),
      danger: readable(dark ? '#ff6f7d' : '#c62839', colors.surface),
      good: readable(dark ? '#5fdda0' : '#0f7d49', colors.surface),
      scrim: alpha(mix(colors.background, '#000000', 0.6), 0.65),
    },
  };
}

export interface Problem { color: ColorName; on: ColorName; ratio: number; fix: string }

/** Pairs that are hard to read, each with a colour that would do. */
export function problems(theme: Theme): Problem[] {
  const pairs: [ColorName, ColorName][] = [['text', 'background'], ['text', 'surface'], ['text', 'elevated'], ['muted', 'background'], ['muted', 'surface']];
  const out: Problem[] = [];
  for (const [color, ground] of pairs) {
    const ratio = contrast(theme.colors[color], theme.colors[ground]);
    if (ratio < 4.5) out.push({ color, on: ground, ratio, fix: readable(theme.colors[color], theme.colors[ground]) });
  }
  return out;
}

/** Applies fixes until everything can be read, or gives up on grounds that contradict each other. */
export function repaired(theme: Theme): Theme {
  let next = theme;
  for (let i = 0; i < 8; i++) {
    const first = problems(next)[0];
    if (!first) break;
    next = { ...next, colors: { ...next.colors, [first.color]: first.fix } };
  }
  return next;
}
