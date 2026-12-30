import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { CollectionTop } from '@/components/Collection';
import { useLook } from '@/components/look';
import { TrackList } from '@/components/tracks';
import { Empty, IconButton } from '@/components/ui';
import type { Artist } from '@/data/types';
import { openPage } from '@/lib/open';
import { useApp } from '@/services/hooks';

export default function ArtistScreen() {
  const app = useApp();
  const { c } = useLook();
  const { ref } = useLocalSearchParams<{ ref: string }>();
  const [artist, setArtist] = useState<Artist | null | undefined>();
  useEffect(() => {
    let on = true;
    app.api.call<Artist>('GET', `/v1/artists/${encodeURIComponent(ref)}`).then((a) => {
      app.learn(a.tracks ?? []);
      if (on) setArtist(a);
    }, (e) => { if (on) setArtist(null); app.fail(e); });
    return () => { on = false; };
  }, [app, ref]);
  if (artist === undefined) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={c.accent} /></View>;
  if (!artist) return <Empty icon="people" title={app.t('noResults')} />;
  const refs = (artist.tracks ?? []).map((t) => t.ref);
  return (
    <TrackList rows={refs.map((r) => ({ key: r, ref: r }))} header={
      <CollectionTop round title={artist.name} note={artist.bio?.slice(0, 280)} seed={artist.name} cover={refs[0]} refs={refs}>
        {artist.link ? <IconButton name="link" size={22} label={app.t('source')} onPress={() => void openPage(artist.link!)} /> : null}
      </CollectionTop>} />
  );
}
