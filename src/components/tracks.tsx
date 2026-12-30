import { router } from 'expo-router';
import { createContext, type ReactElement, type ReactNode, use, useState } from 'react';
import { FlatList, Platform, Pressable, Share, View } from 'react-native';

import { Cover } from '@/components/Cover';
import { Icon } from '@/components/icons';
import { useLook, useWide } from '@/components/look';
import { Button, Field, IconButton, MenuItem, Sheet, T } from '@/components/ui';
import type { TrackFields } from '@/data/types';
import { time } from '@/lib/format';
import { openPage } from '@/lib/open';
import { useApp } from '@/services/hooks';

export interface Row { key: string; ref: string; title?: string; artist?: string; note?: string; menu?: { label: string; onPress: () => void } }

const Menu = createContext<(row: Row) => void>(() => {});
export const useTrackMenu = () => use(Menu);

export function goToArtist(ref: string | undefined, name: string): void {
  if (ref) router.push({ pathname: '/artist/[ref]', params: { ref } });
  else router.push({ pathname: '/library', params: { artist: name } });
}

export async function copyText(text: string): Promise<void> {
  if (Platform.OS === 'web') await navigator.clipboard.writeText(text);
  else await Share.share({ message: text });
}

function MenuSheet({ row, onClose }: { row: Row; onClose: () => void }) {
  const app = useApp();
  const [page, setPage] = useState<'menu' | 'lists' | 'edit' | 'report'>('menu');
  const [name, setName] = useState('');
  const [fields, setFields] = useState<TrackFields>({});
  const [text, setText] = useState('');
  const [contact, setContact] = useState(app.me?.email ?? '');
  const track = app.track(row.ref);
  const file = row.ref.startsWith('lib:') ? app.library.state.tracks.get(row.ref.slice(4)) : undefined;
  const pin = `track:${row.ref}`;
  const then = (work: () => void) => () => { work(); onClose(); };
  const title = row.title ?? track?.title ?? '…';
  if (page === 'lists') {
    const lists = [...app.library.state.playlists.values()].filter((p) => !p.deleted).sort((a, b) => a.name.localeCompare(b.name));
    return (
      <Sheet open title={app.t('addToPlaylist')} onClose={onClose}>
        <Field label={app.t('newPlaylist')} value={name} onChangeText={setName} placeholder={app.t('playlistName')} maxLength={100} />
        {name.trim() ? <Button kind="main" label={app.t('create')} onPress={then(() => app.newPlaylist(name.trim(), [row.ref]))} /> : null}
        <View>{lists.map((p) => <MenuItem key={p.id} icon="queue" label={p.name} onPress={then(() => app.addToPlaylist(p.id, [row.ref]))} />)}</View>
      </Sheet>
    );
  }
  if (page === 'edit' && file) {
    const input = (key: 'title' | 'artist' | 'album' | 'genre', label: string) => <Field label={label} value={fields[key] ?? file[key]} onChangeText={(v) => setFields({ ...fields, [key]: v })} maxLength={300} />;
    const number = (key: 'year' | 'track_no', label: string) => <Field label={label} inputMode="numeric" value={String((fields[key] ?? file[key]) || '')} onChangeText={(v) => setFields({ ...fields, [key]: Number(v.replace(/\D/g, '').slice(0, 4)) })} />;
    return (
      <Sheet open title={app.t('editTrack')} onClose={onClose}>
        {input('title', app.t('title'))}
        {input('artist', app.t('artist'))}
        {input('album', app.t('album'))}
        {input('genre', app.t('genre'))}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>{number('year', app.t('year'))}</View>
          <View style={{ flex: 1 }}>{number('track_no', app.t('trackNo'))}</View>
        </View>
        <Button kind="main" label={app.t('save')} disabled={Object.keys(fields).length === 0} onPress={then(() => app.change({ op: 'track.edit', target: file.id, fields }))} />
      </Sheet>
    );
  }
  if (page === 'report') {
    const send = (kind: string) => () => void app.act(async () => {
      await app.api.call('POST', '/v1/complaints', { object_id: row.ref.split(':')[1], kind, contact, text });
      app.say(app.t('sent'));
      onClose();
    });
    return (
      <Sheet open title={app.t('complain')} onClose={onClose}>
        <Field label={app.t('complainText')} value={text} onChangeText={setText} multiline maxLength={5000} />
        <Field label={app.t('contact')} value={contact} onChangeText={setContact} inputMode="email" autoCapitalize="none" />
        {(['copyright', 'abuse', 'other'] as const).map((k) => <Button key={k} label={app.t(k)} disabled={!text.trim()} onPress={send(k)} />)}
      </Sheet>
    );
  }
  const canPlay = !file || file.state === 'ready';
  return (
    <Sheet open title={title} onClose={onClose}>
      <View>
        {canPlay && row.ref ? (
          <>
            <MenuItem icon={app.isLiked(row.ref) ? 'liked' : 'heart'} on={app.isLiked(row.ref)} label={app.t('like')} onPress={then(() => app.toggleLike(row.ref))} />
            <MenuItem icon="queue" label={app.t('playNext')} onPress={then(() => app.enqueue([row.ref], true))} />
            <MenuItem icon="plus" label={app.t('addToQueue')} onPress={then(() => app.enqueue([row.ref]))} />
            <MenuItem icon="library" label={app.t('addToPlaylist')} onPress={() => setPage('lists')} />
            {app.guest ? null : <MenuItem icon="wave" label={app.t('similar')} onPress={then(() => void app.act(() => app.startDrift({ mood: '', activity: '', novelty: 0.6, sources: [], like: row.ref })))} />}
            <MenuItem icon="nope" label={app.t('dislike')} onPress={then(() => app.dislike(row.ref))} />
          </>
        ) : null}
        {row.menu ? <MenuItem icon="close" label={row.menu.label} onPress={then(row.menu.onPress)} /> : null}
        {app.mayDownload(row.ref) && canPlay ? <MenuItem icon="download" on={app.downloads.pins.has(pin)} label={app.t(app.downloads.pins.has(pin) ? 'removeDownload' : 'download')} onPress={then(() => void app.downloads.setPin(pin, !app.downloads.pins.has(pin)))} /> : null}
        {track?.artist ? <MenuItem icon="people" label={app.t('goToArtist')} onPress={then(() => goToArtist(track.artist_ref, track.artist))} /> : null}
        {file?.album ? <MenuItem icon="file" label={app.t('goToAlbum')} onPress={then(() => router.push({ pathname: '/album', params: { artist: file.album_artist || file.artist, album: file.album } }))} /> : null}
        {track?.link ? <MenuItem icon="link" label={app.t('source')} onPress={then(() => void openPage(track.link!))} /> : null}
        {file ? <MenuItem icon="edit" label={app.t('editTrack')} onPress={() => setPage('edit')} /> : null}
        {row.ref.startsWith('artist:') ? <MenuItem icon="flag" label={app.t('complain')} onPress={() => setPage('report')} /> : null}
        {file?.state === 'failed' ? <MenuItem icon="repeat" label={app.t('retry')} onPress={then(() => void app.act(() => app.api.call('POST', `/v1/tracks/${file.id}/retry`)))} /> : null}
        {file ? <MenuItem icon="trash" danger label={app.t('delete')} onPress={then(() => app.change({ op: 'track.delete', target: file.id }))} /> : null}
      </View>
      {track?.copyright || track?.license ? <T kind="small" color="muted">{[track.copyright, track.license].filter(Boolean).join(' · ')}</T> : null}
    </Sheet>
  );
}

export function TrackMenuProvider({ children }: { children: ReactNode }) {
  const [row, setRow] = useState<Row | null>(null);
  return (
    <Menu value={setRow}>
      {children}
      {row ? <MenuSheet row={row} onClose={() => setRow(null)} /> : null}
    </Menu>
  );
}

export function TrackRow({ row, index, onPlay, numbered }: { row: Row; index: number; onPlay: () => void; numbered?: boolean }) {
  const app = useApp();
  const { c, radius } = useLook();
  const { wide } = useWide();
  const menu = useTrackMenu();
  const track = row.ref ? app.track(row.ref) : undefined;
  const file = row.ref.startsWith('lib:') ? app.library.state.tracks.get(row.ref.slice(4)) : undefined;
  const title = row.title ?? track?.title ?? '…';
  const artist = row.artist ?? track?.artist ?? '';
  const off = !row.ref || (!!file && (file.state !== 'ready' || file.deleted));
  const unreachable = !app.live.online && !app.downloads.saved.has(row.ref);
  const playing = !!row.ref && app.shown.current?.ref === row.ref;
  const reason = file?.state === 'failed' ? app.t('failed') : file?.state === 'processing' ? app.t('processing') : file?.state === 'uploading' ? app.t('sending') : !row.ref ? app.t('notFound') : '';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: Math.min(radius, 12), backgroundColor: playing ? c.accentSoft : 'transparent' }}>
      <Pressable
        role="button" aria-label={`${title}, ${artist}`} aria-disabled={off} disabled={off} onPress={onPlay} onLongPress={() => menu(row)}
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: Math.min(radius, 12), opacity: off || unreachable ? 0.45 : 1, backgroundColor: hovered && !playing ? c.hover : 'transparent' })}
      >
        {numbered ? <T kind="label" color={playing ? 'accentText' : 'muted'} style={{ width: 26, textAlign: 'center' }}>{file?.track_no || index + 1}</T> : <Cover refs={row.ref} seed={track?.album || `${artist}${title}`} size={46} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T kind="strong" lines={1} color={playing ? 'accentText' : 'text'}>{title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {app.downloads.saved.has(row.ref) ? <Icon name="check" size={13} color={c.good} /> : null}
            <T kind="small" color={file?.state === 'failed' ? 'danger' : 'muted'} lines={1} style={{ flexShrink: 1 }}>{row.note ?? [reason, artist || (row.ref ? app.t('unknownArtist') : '')].filter(Boolean).join(' · ')}</T>
          </View>
        </View>
        {wide && track?.album ? <T kind="small" color="muted" lines={1} style={{ width: '28%' }}>{track.album}</T> : null}
        <T kind="small" color="muted" style={{ fontVariant: ['tabular-nums'] }}>{track?.duration_ms ? time(track.duration_ms) : ''}</T>
      </Pressable>
      {row.ref && !off && wide ? <IconButton name={app.isLiked(row.ref) ? 'liked' : 'heart'} size={19} on={app.isLiked(row.ref)} label={app.t('like')} onPress={() => app.toggleLike(row.ref)} /> : null}
      <IconButton name="more" size={20} label={`${app.t('more')}: ${title}`} onPress={() => menu(row)} />
    </View>
  );
}

/** A list of any length: only what is on the screen is drawn. */
export function TrackList({ rows, header, empty, numbered, footer, render }: { rows: Row[]; header?: ReactElement; empty?: ReactElement; footer?: ReactElement; numbered?: boolean; render?: (row: Row, index: number, play: () => void) => ReactElement | null }) {
  const app = useApp();
  const { wide } = useWide();
  const playable = rows.filter((r) => r.ref && (!r.ref.startsWith('lib:') || app.library.state.tracks.get(r.ref.slice(4))?.state === 'ready'));
  const play = (row: Row) => () => app.play(playable.map((r) => r.ref), Math.max(0, playable.indexOf(row)));
  return (
    <FlatList
      data={rows} keyExtractor={(r) => r.key} ListHeaderComponent={header} ListEmptyComponent={empty} ListFooterComponent={footer} initialNumToRender={20} windowSize={9} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: wide ? 28 : 12, paddingBottom: 32, maxWidth: 1240, width: '100%', alignSelf: 'center' }}
      renderItem={({ item, index }) => render?.(item, index, play(item)) ?? <TrackRow row={item} index={index} numbered={numbered} onPlay={play(item)} />}
    />
  );
}
