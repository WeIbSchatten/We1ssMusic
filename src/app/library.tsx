import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover } from '@/components/Cover';
import { Icon } from '@/components/icons';
import { useLook, useWide } from '@/components/look';
import { PageTop } from '@/components/Shell';
import { TrackList } from '@/components/tracks';
import { UploadSheet } from '@/components/Uploads';
import { Button, Chips, Empty, Field, IconButton, Sheet, T } from '@/components/ui';
import type { FileTrack } from '@/data/types';
import { useApp } from '@/services/hooks';

type Tab = 'playlists' | 'tracks' | 'albums' | 'artists';
type Sort = 'new' | 'title' | 'artist';

export function Tile({ title, note, seed, refs, onPress, round, icon }: { title: string; note?: string; seed: string; refs?: string; onPress: () => void; round?: boolean; icon?: 'liked' }) {
  const { c, radius } = useLook();
  return (
    <Pressable role="link" aria-label={title} onPress={onPress} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 8, borderRadius: Math.min(radius, 14), backgroundColor: hovered ? c.hover : 'transparent' })}>
      {icon ? <View style={{ width: 56, height: 56, borderRadius: Math.min(radius, 11), backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={26} color={c.onAccent} /></View> : <Cover refs={refs} seed={seed} size={56} round={round} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T kind="strong" lines={1}>{title}</T>
        {note ? <T kind="small" color="muted" lines={1}>{note}</T> : null}
      </View>
      <Icon name="right" size={18} color={c.muted} />
    </Pressable>
  );
}

export default function LibraryScreen() {
  const app = useApp();
  const { wide } = useWide();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ artist?: string }>();
  const [tab, setTab] = useState<Tab>('playlists');
  const [sort, setSort] = useState<Sort>('new');
  const [text, setText] = useState('');
  const [upload, setUpload] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const { state } = app.library;
  const only = params.artist;
  const shown: Tab = only ? 'tracks' : tab;

  const files = useMemo(() => [...state.tracks.values()].filter((t) => !t.deleted), [state]);
  const match = (...parts: string[]) => parts.join('\n').toLocaleLowerCase().includes(text.trim().toLocaleLowerCase());
  const tracks = files.filter((t) => (!only || t.artist === only || t.album_artist === only) && match(t.title, t.artist, t.album)).sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title);
    if (sort === 'artist') return a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || a.disc_no - b.disc_no || a.track_no - b.track_no;
    return a.created_at < b.created_at ? 1 : -1;
  });
  const group = (key: (t: FileTrack) => string) => {
    const out = new Map<string, FileTrack[]>();
    for (const t of files) if (t.state === 'ready' && key(t)) out.set(key(t), [...(out.get(key(t)) ?? []), t]);
    return [...out.entries()].sort(([a], [b]) => a.localeCompare(b));
  };
  const lists = [...state.playlists.values()].filter((p) => !p.deleted && match(p.name)).sort((a, b) => a.name.localeCompare(b.name));

  const header = (
    <View style={{ gap: 14, paddingTop: (wide ? 24 : 10) + insets.top, paddingBottom: 12, paddingHorizontal: 4 }}>
      <PageTop title={only ?? app.t('library')} back={!!only} right={<View style={{ flexDirection: 'row' }}>
        <IconButton name="plus" size={24} label={app.t('newPlaylist')} onPress={() => setNaming('')} />
        <IconButton name="upload" size={23} label={app.t('upload')} onPress={() => setUpload(true)} />
      </View>} />
      {only ? null : <Chips options={(['playlists', 'tracks', 'albums', 'artists'] as const).map((id) => ({ id, label: app.t(id) }))} value={tab} onChange={setTab} />}
      {files.length + lists.length > 5 || text ? <Field label={app.t('filter')} value={text} onChangeText={setText} inputMode="search" autoCorrect={false} /> : null}
      {shown === 'tracks' && files.length > 1 ? <Chips options={[{ id: 'new', label: app.t('sortNew') }, { id: 'title', label: app.t('sortTitle') }, { id: 'artist', label: app.t('sortArtist') }]} value={sort} onChange={setSort} /> : null}
      {shown === 'playlists' ? (
        <View>
          <Tile title={app.t('likes')} note={app.t('nTracks', { n: app.entries('like').length })} seed="likes" icon="liked" onPress={() => router.push('/likes')} />
          {lists.map((p) => <Tile key={p.id} title={p.name} note={app.t('nTracks', { n: app.items(p.id).length })} seed={p.id} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: p.id } })} />)}
        </View>
      ) : shown === 'albums' ? (
        <View>{group((t) => (t.album ? `${t.album}\n${t.album_artist || t.artist}` : '')).filter(([k]) => match(k)).map(([k, list]) => {
          const [album = '', artist = ''] = k.split('\n');
          return <Tile key={k} title={album} note={artist} refs={`lib:${list[0]!.id}`} seed={album} onPress={() => router.push({ pathname: '/album', params: { artist, album } })} />;
        })}</View>
      ) : shown === 'artists' ? (
        <View>{group((t) => t.artist).filter(([k]) => match(k)).map(([name, list]) => <Tile key={name} round title={name} note={app.t('nTracks', { n: list.length })} seed={name} onPress={() => router.push({ pathname: '/library', params: { artist: name } })} />)}</View>
      ) : null}
    </View>
  );
  return (
    <>
      <TrackList
        rows={shown === 'tracks' ? tracks.map((t) => ({ key: t.id, ref: `lib:${t.id}` })) : []} header={header}
        empty={files.length === 0 && !text ? (
          <Empty icon="file" title={app.t('emptyLibrary')} text={app.t('emptyLibraryHint')}>
            <Button kind="main" icon="upload" label={app.t('upload')} onPress={() => setUpload(true)} />
            <Button label={app.t('transfer')} onPress={() => router.push('/transfer')} />
          </Empty>
        ) : shown === 'tracks' ? <Empty icon="search" title={app.t('noResults')} /> : undefined}
      />
      <UploadSheet open={upload} onClose={() => setUpload(false)} />
      <Sheet open={naming !== null} title={app.t('newPlaylist')} onClose={() => setNaming(null)}>
        <Field label={app.t('playlistName')} value={naming ?? ''} onChangeText={setNaming} autoFocus maxLength={100} />
        <Button kind="main" label={app.t('create')} disabled={!naming?.trim()} onPress={() => { const id = app.newPlaylist(naming!.trim()); setNaming(null); router.push({ pathname: '/playlist/[id]', params: { id } }); }} />
        <Button kind="quiet" label={app.t('transfer')} onPress={() => { setNaming(null); router.push('/transfer'); }} />
      </Sheet>
    </>
  );
}
