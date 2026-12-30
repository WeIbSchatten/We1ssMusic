import { createContext, type ReactNode, use, useEffect, useMemo } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';

import { useApp } from '@/services/hooks';
import { BUILTIN, type Look, lookOf } from '@/theme/builtin';
import { type Base, type Theme, parseTheme } from '@/theme/schema';

const Context = createContext<Look>(lookOf(BUILTIN.dark));
export const useLook = () => use(Context);

export interface ThemeChoice { mode: 'system' | 'fixed'; id: string; night: Base }
export const defaultChoice: ThemeChoice = { mode: 'system', id: 'dark', night: 'dark' };

export function themeById(id: string, mine: { key: string; value: unknown }[]): Theme {
  if (id in BUILTIN) return BUILTIN[id as Base];
  return parseTheme(mine.find((t) => t.key === id)?.value) ?? BUILTIN.dark;
}

export function LookProvider({ children, theme }: { children: ReactNode; theme?: Theme }) {
  const app = useApp();
  const system = useColorScheme();
  const choice = app.setting<ThemeChoice>('look', defaultChoice);
  const mine = app.phase === 'in' ? app.entries('theme') : [];
  const chosen = theme ?? (choice.mode === 'system' ? (system === 'light' ? BUILTIN.light : BUILTIN[choice.night]) : themeById(choice.id, mine));
  const key = JSON.stringify(chosen);
  const look = useMemo(() => lookOf(JSON.parse(key) as Theme), [key]);
  useEffect(() => {
    if (Platform.OS !== 'web' || theme) return;
    document.documentElement.style.backgroundColor = look.c.background;
    document.documentElement.style.colorScheme = look.dark ? 'dark' : 'light';
  }, [look, theme]);
  return <Context value={look}>{children}</Context>;
}

/** Wide screens get a sidebar and a player along the bottom, narrow ones get tabs. */
export function useWide() {
  const { width } = useWindowDimensions();
  return { wide: width >= 860, queue: width >= 1180, width };
}
