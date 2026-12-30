import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Cover } from '@/components/Cover';
import { DriftCard, GenrePicker } from '@/components/Drift';
import { useLook, useWide } from '@/components/look';
import { Page, PageTop } from '@/components/Shell';
import { useTrackMenu } from '@/components/tracks';
import { IconButton, T } from '@/components/ui';
import type { SearchResult, Track } from '@/data/types';
import { useApp } from '@/services/hooks';

function Shelf({ title, tracks }: { title: string; tracks: Track[] }) {
  const app = useApp();
  const { c, radius } = useLook();
  const menu = useTrackMenu();
  if (tracks.length === 0) return null;
  return (
    <View style={{ gap: 12 }}>
      <T kind="heading">{title}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ marginHorizontal: -8 }}>
        {tracks.map((t, i) => (
          <Pressable key={t.ref} role="button" aria-label={`${t.title}, ${t.artist}`} onPress={() => app.play(tracks.map((x) => x.ref), i)} onLongPress={() => menu({ key: t.ref, ref: t.ref })}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({ width: 164, padding: 8, gap: 8, borderRadius: radius, backgroundColor: hovered ? c.hover : 'transparent' })}>
            <Cover refs={t.ref} seed={t.album || `${t.artist}${t.title}`} size={148} />
            <View>
              <T kind="strong" lines={1}>{t.title}</T>
              <T kind="small" color="muted" lines={1}>{t.artist}</T>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default function Home() {
  const app = useApp();
  const { wide } = useWide();
  const [popular, setPopular] = useState<Track[]>([]);
  const online = app.live.online;
  useEffect(() => {
    if (!online) return;
    let on = true;
    app.api.call<SearchResult[]>('GET', '/v1/browse?limit=20').then((r) => {
      const tracks = r.flatMap((s) => s.tracks);
      app.learn(tracks);
      if (on) setPopular(tracks);
    }, () => {});
    return () => { on = false; };
  }, [app, online]);
  const recent = [...app.library.state.tracks.values()].filter((t) => !t.deleted && t.state === 'ready').sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 20).map((t) => app.fileTrack(t));
  const newcomer = online && recent.length === 0 && app.entries('like').length === 0 && app.setting<string[]>('genres', []).length === 0;
  return (
    <Page>
      <PageTop title={app.t('home')} right={wide ? null : <IconButton name="gear" size={24} label={app.t('settings')} onPress={() => router.push('/settings')} />} />
      {newcomer ? <GenrePicker onDone={() => void app.act(() => app.startDrift({ mood: '', activity: '', novelty: 1, sources: [] }))} /> : <DriftCard />}
      <Shelf title={app.t('recent')} tracks={recent} />
      <Shelf title={app.t('popular')} tracks={popular} />
      {!online ? <T color="muted">{app.t('offlineHint')}</T> : null}
    </Page>
  );
}
