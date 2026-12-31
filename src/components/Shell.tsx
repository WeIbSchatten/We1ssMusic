import { router, usePathname } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover } from '@/components/Cover';
import { Icon, type IconName, Mark } from '@/components/icons';
import { useLook, useWide } from '@/components/look';
import { CircleRequests, MiniPlayer, NearbyCircle, PlayerBar, QueueList } from '@/components/Player';
import { IconButton, T } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { UpdateBar } from '@/components/Update';
import { useApp } from '@/services/hooks';

type Place = '/' | '/search' | '/library' | '/circle' | '/settings';
const PLACES: { path: Place; icon: IconName; label: Key; tab: boolean }[] = [
  { path: '/', icon: 'home', label: 'home', tab: true }, { path: '/search', icon: 'search', label: 'search', tab: true }, { path: '/library', icon: 'library', label: 'library', tab: true },
  { path: '/circle', icon: 'people', label: 'circle', tab: true }, { path: '/settings', icon: 'gear', label: 'settings', tab: false },
];

function Side() {
  const app = useApp();
  const { c, radius } = useLook();
  const path = usePathname();
  const lists = [...app.library.state.playlists.values()].filter((p) => !p.deleted).sort((a, b) => a.name.localeCompare(b.name));
  const row = (on: boolean) => ({ hovered }: { pressed: boolean; hovered?: boolean }) => ({ flexDirection: 'row' as const, alignItems: 'center' as const, gap: 14, minHeight: 44, paddingHorizontal: 12, borderRadius: Math.min(radius, 12), backgroundColor: on ? c.accentSoft : hovered ? c.hover : 'transparent' });
  return (
    <View role="navigation" style={{ width: 256, backgroundColor: c.surface, borderRightWidth: 1, borderColor: c.line, padding: 14, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 16 }}>
        <Mark size={30} color={c.accent} second={c.accent2} />
        <T kind="heading">We1ssMusic</T>
      </View>
      {PLACES.map((p) => {
        const on = path === p.path;
        return (
          <Pressable key={p.path} role="link" aria-current={on ? 'page' : undefined} aria-label={app.t(p.label)} onPress={() => router.navigate(p.path)} style={row(on)}>
            <Icon name={p.icon} size={21} color={on ? c.accentText : c.muted} />
            <T kind="strong" color={on ? 'text' : 'muted'}>{app.t(p.label)}</T>
          </Pressable>
        );
      })}
      <View style={{ height: 1, backgroundColor: c.line, marginVertical: 12, marginHorizontal: 8 }} />
      <ScrollView showsVerticalScrollIndicator={false}>
        <Pressable role="link" aria-label={app.t('likes')} onPress={() => router.navigate('/likes')} style={row(path === '/likes')}>
          <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Icon name="liked" size={17} color={c.onAccent} /></View>
          <T kind="strong" lines={1} style={{ flex: 1 }}>{app.t('likes')}</T>
        </Pressable>
        {lists.map((p) => (
          <Pressable key={p.id} role="link" aria-label={p.name} onPress={() => router.navigate({ pathname: '/playlist/[id]', params: { id: p.id } })} style={row(path === `/playlist/${p.id}`)}>
            <Cover seed={p.id} size={32} />
            <T kind="strong" color="muted" lines={1} style={{ flex: 1 }}>{p.name}</T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function Tabs() {
  const app = useApp();
  const { c } = useLook();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  return (
    <View role="navigation" style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.line, paddingBottom: insets.bottom, paddingTop: 4 }}>
      {PLACES.filter((p) => p.tab).map((p) => {
        const on = path === p.path;
        return (
          <Pressable key={p.path} role="link" aria-current={on ? 'page' : undefined} aria-label={app.t(p.label)} onPress={() => router.navigate(p.path)} style={{ flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
            <Icon name={p.icon} size={23} color={on ? c.accentText : c.muted} />
            <T kind="small" color={on ? 'accentText' : 'muted'} lines={1} style={{ fontSize: 11, lineHeight: 14 }}>{app.t(p.label)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const app = useApp();
  const { c } = useLook();
  const { wide, queue: room } = useWide();
  const [queue, setQueue] = useState(false);
  const path = usePathname();
  if (path === '/player' && !wide) return <View style={{ flex: 1, backgroundColor: c.background }}>{children}</View>;
  if (!wide) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <View role="main" style={{ flex: 1 }}>{children}</View>
        <UpdateBar />
        <NearbyCircle />
        <CircleRequests />
        <MiniPlayer />
        <Tabs />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Side />
        <View role="main" style={{ flex: 1, minWidth: 0 }}>
          {children}
          <UpdateBar />
          <CircleRequests />
        </View>
        {queue ? (
          <View role="complementary" aria-label={app.t('queue')} style={[{ width: 340, backgroundColor: c.surface, borderLeftWidth: 1, borderColor: c.line }, room ? null : { position: 'absolute', right: 0, top: 0, bottom: 0, boxShadow: '-12px 0 40px rgba(0,0,0,0.3)' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 12 }}>
              <T kind="heading" style={{ flex: 1 }}>{app.t('queue')}</T>
              <IconButton name="close" label={app.t('close')} onPress={() => setQueue(false)} />
            </View>
            <QueueList />
          </View>
        ) : null}
      </View>
      <PlayerBar queueOpen={queue} onQueue={() => setQueue(!queue)} />
    </View>
  );
}

/** The top of a screen: a way back on phones, the title and what can be done here. */
export function Page({ title, children, back, scroll = true }: { title?: string; children: ReactNode; back?: boolean; scroll?: boolean }) {
  const { wide } = useWide();
  const insets = useSafeAreaInsets();
  const inside = (
    <>
      <PageTop title={title} back={back} />
      {children}
    </>
  );
  const style = { paddingHorizontal: wide ? 32 : 16, paddingTop: (wide ? 24 : 10) + insets.top, maxWidth: 1240, width: '100%' as const, alignSelf: 'center' as const };
  if (!scroll) return <View style={[style, { flex: 1 }]}>{inside}</View>;
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[style, { paddingBottom: 48, gap: 20 }]}>{inside}</ScrollView>;
}

export function PageTop({ title, back, right }: { title?: string; back?: boolean; right?: ReactNode }) {
  const app = useApp();
  if (!title && !back && !right) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
      {back ? <View style={{ marginLeft: -8 }}><IconButton name="back" size={24} label={app.t('back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} /></View> : null}
      <View style={{ flex: 1 }}>{title ? <T kind="title" lines={1}>{title}</T> : null}</View>
      {right}
    </View>
  );
}
