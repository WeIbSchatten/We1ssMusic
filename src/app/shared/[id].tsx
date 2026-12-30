import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { CollectionTop } from '@/components/Collection';
import { TrackList } from '@/components/tracks';
import { Button, Empty } from '@/components/ui';
import { useApp } from '@/services/hooks';

interface Shared { name: string; note: string; owner: string; items: { ref?: string; title?: string; artist?: string }[] }

export default function SharedScreen() {
  const app = useApp();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [list, setList] = useState<Shared | null>(null);
  useEffect(() => {
    app.api.call<Shared>('GET', `/v1/shared/${encodeURIComponent(id)}`).then(setList, app.fail);
  }, [app, id]);
  if (!list) return <Empty icon="link" title={app.t('sharedBy', { name: '…' })} />;
  const refs = list.items.map((i) => i.ref ?? '');
  return (
    <TrackList rows={list.items.map((i, n) => ({ key: String(n), ref: i.ref ?? '', title: i.ref ? undefined : i.title, artist: i.ref ? undefined : i.artist, note: i.ref ? undefined : `${i.artist ?? ''} · ${app.t('personalFile')}` }))}
      header={
        <CollectionTop title={list.name} note={app.t('sharedBy', { name: list.owner })} seed={id} refs={refs}>
          <Button label={app.t('saveCopy')} disabled={!refs.some(Boolean)} onPress={() => router.replace({ pathname: '/playlist/[id]', params: { id: app.newPlaylist(list.name, refs.filter(Boolean)) } })} />
        </CollectionTop>
      } />
  );
}
