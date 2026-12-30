import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CollectionTop } from '@/components/Collection';
import { useWide } from '@/components/look';
import { type Row, TrackList, TrackRow, copyText } from '@/components/tracks';
import { Button, Empty, Field, IconButton, MenuItem, Sheet, T } from '@/components/ui';
import { between } from '@/lib/position';
import { SITE } from '@/services/config';
import { useApp } from '@/services/hooks';

export default function PlaylistScreen() {
  const app = useApp();
  const { wide } = useWide();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [menu, setMenu] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [order, setOrder] = useState(false);
  const list = app.library.state.playlists.get(id);
  if (!list || list.deleted) return <Empty icon="queue" title={app.t('emptyList')} />;
  const items = app.items(id);
  const rows: Row[] = items.map((i) => ({
    key: i.id, ref: i.ref, title: i.ref ? undefined : i.wanted?.title, artist: i.ref ? undefined : i.wanted?.artist,
    menu: { label: app.t('remove'), onPress: () => app.change({ op: 'item.delete', target: i.id }) },
  }));
  const move = (from: number, to: number) => {
    const rest = items.filter((_, i) => i !== from);
    app.change({ op: 'item.move', target: items[from]!.id, position: between(rest[to - 1]?.position ?? '', rest[to]?.position ?? '') });
  };
  const share = () => void app.act(async () => {
    const { id: key } = await app.api.call<{ id: string }>('POST', `/v1/playlists/${id}/share`);
    await copyText(`${SITE}/shared/${key}`);
    app.say(app.t('copied'));
    setMenu(false);
  });
  return (
    <>
      <TrackList rows={rows} empty={<Empty icon="queue" title={app.t('emptyList')} text={app.t('emptyLibraryHint')} />}
        header={
          <CollectionTop title={list.name} note={list.note} seed={list.id} refs={items.map((i) => i.ref)} pin={`list:${id}`}>
            <IconButton name="sliders" size={22} on={order} label={app.t('editOrder')} onPress={() => setOrder(!order)} />
            <IconButton name="more" size={24} label={app.t('more')} onPress={() => setMenu(true)} />
          </CollectionTop>
        }
        render={(row, index, play) => {
          const item = items[index]!;
          const suggested = item.ref ? undefined : item.wanted?.suggestion;
          const guess = suggested ? app.track(suggested) : undefined;
          return (
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1, minWidth: 0 }}><TrackRow row={row} index={index} onPlay={play} /></View>
                {order ? <>
                  <IconButton name="upload" size={18} disabled={index === 0} label={app.t('previous')} onPress={() => move(index, index - 1)} />
                  <IconButton name="download" size={18} disabled={index === items.length - 1} label={app.t('next')} onPress={() => move(index, index + 1)} />
                </> : null}
              </View>
              {suggested && guess ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingLeft: 66, paddingBottom: 8 }}>
                  <T kind="small" color="muted" lines={wide ? 1 : 2} style={{ flexShrink: 1 }}>{app.t('maybeThis')}: {guess.artist} — {guess.title}</T>
                  <Button kind="quiet" label={app.t('confirmMatch')} onPress={() => app.change({ op: 'item.resolve', target: item.id, ref: suggested })} />
                </View>
              ) : null}
            </View>
          );
        }} />
      <Sheet open={menu} title={list.name} onClose={() => { setMenu(false); setName(null); }}>
        {name === null ? (
          <View>
            <MenuItem icon="edit" label={app.t('rename')} onPress={() => setName(list.name)} />
            <MenuItem icon="link" label={app.t('sharePlaylist')} onPress={share} />
            <MenuItem icon="close" label={app.t('unshare')} onPress={() => void app.act(async () => { await app.api.call('DELETE', `/v1/playlists/${id}/share`); app.say(app.t('done')); setMenu(false); })} />
            <MenuItem icon="trash" danger label={app.t('delete')} onPress={() => { setMenu(false); app.change({ op: 'playlist.delete', target: id }); router.replace('/library'); }} />
          </View>
        ) : (
          <>
            <Field label={app.t('playlistName')} value={name} onChangeText={setName} autoFocus maxLength={100} />
            <Button kind="main" disabled={!name.trim()} label={app.t('save')} onPress={() => { app.change({ op: 'playlist.put', target: id, name: name.trim(), note: list.note }); setName(null); setMenu(false); }} />
          </>
        )}
      </Sheet>
    </>
  );
}
