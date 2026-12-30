import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GENRES } from '@/components/Drift';
import { useLook, useWide } from '@/components/look';
import { PageTop } from '@/components/Shell';
import { TrackList } from '@/components/tracks';
import { Chips, Empty, Field, T } from '@/components/ui';
import type { SearchResult, Track } from '@/data/types';
import { useApp } from '@/services/hooks';

export default function Search() {
  const app = useApp();
  const { c } = useLook();
  const { wide } = useWide();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [genre, setGenre] = useState('');
  const [found, setFound] = useState<{ key: string; results: SearchResult[] } | null>(null);
  const key = text.trim() ? `q ${text.trim()}` : genre ? `g ${genre}` : '';
  useEffect(() => {
    if (!key) return;
    let on = true;
    // Waits until typing stops, so that a word is one question and not ten.
    const id = setTimeout(() => {
      const path = key.startsWith('q ') ? `/v1/search?limit=40&q=${encodeURIComponent(key.slice(2))}` : `/v1/browse?limit=60&period=month&genre=${encodeURIComponent(key.slice(2))}`;
      app.api.call<SearchResult[]>('GET', path).then((results) => {
        app.learn(results.flatMap((r) => r.tracks));
        if (on) setFound({ key, results });
      }, (e) => { if (on) { setFound({ key, results: [] }); app.fail(e); } });
    }, key.startsWith('q ') ? 300 : 0);
    return () => { on = false; clearTimeout(id); };
  }, [app, key]);

  const ready = found?.key === key ? found.results : null;
  const names: Record<string, string> = { lib: app.t('srcLib'), audius: app.t('srcAudius'), artist: app.t('srcArtist') };
  const rows = (ready ?? []).flatMap((r) => r.tracks.map((t: Track) => ({ key: t.ref, ref: t.ref, note: wide ? undefined : `${t.artist} · ${names[r.source] ?? r.source}` })));
  return (
    <TrackList
      rows={key ? rows : []}
      header={
        <View style={{ gap: 16, paddingTop: (wide ? 24 : 10) + insets.top, paddingBottom: 14, paddingHorizontal: 4 }}>
          <PageTop title={app.t('search')} />
          <Field label={app.t('searchHint')} value={text} onChangeText={(v) => { setText(v); setGenre(''); }} inputMode="search" autoCorrect={false} maxLength={100} />
          {text.trim() ? null : <Chips options={GENRES.map((g) => ({ id: g, label: g }))} value={genre} onChange={(g) => setGenre(g === genre ? '' : g)} />}
          {key && !ready ? <ActivityIndicator color={c.accent} /> : null}
          {ready?.filter((r) => r.failed).map((r) => <T key={r.source} kind="small" color="danger">{app.t('sourceFailed', { name: names[r.source] ?? r.source })}</T>)}
        </View>
      }
      empty={key && ready ? <Empty icon="search" title={app.t('noResults')} /> : undefined}
    />
  );
}
