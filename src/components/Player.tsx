import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover } from '@/components/Cover';
import { Icon, type IconName } from '@/components/icons';
import { useLook, useWide } from '@/components/look';
import { goToArtist, useTrackMenu } from '@/components/tracks';
import { Button, IconButton, MenuItem, Sheet, Slider, T } from '@/components/ui';
import type { Device } from '@/data/types';
import { time } from '@/lib/format';
import type { Key } from '@/lib/i18n';
import { useApp } from '@/services/hooks';

/** The position moves by itself between the messages. */
function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

function useNow() {
  const app = useApp();
  const { state, current } = app.shown;
  const track = current && app.track(current.ref);
  return { app, state, current, track, title: current ? (track?.title ?? '…') : app.t('nothingPlays'), artist: track?.artist || (current ? app.t('unknownArtist') : '') };
}

function Progress({ times = true }: { times?: boolean }) {
  useTick(500);
  const { app, track, current } = useNow();
  const length = track?.duration_ms ?? 0;
  const at = Math.min(app.shown.position(), length || Infinity);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' }}>
      {times ? <T kind="small" color="muted" lines={1} style={{ minWidth: 44, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{current ? time(at) : ''}</T> : null}
      <Slider label={app.t('play')} value={current ? at : 0} max={length || 1} step={5000} live={false} onChange={(v) => app.press({ op: 'seek', position_ms: Math.round(v) })} />
      {times ? <T kind="small" color="muted" lines={1} style={{ minWidth: 44, fontVariant: ['tabular-nums'] }}>{length ? time(length) : ''}</T> : null}
    </View>
  );
}

function Controls({ big }: { big?: boolean }) {
  const { app, state, current } = useNow();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: big ? 'space-between' : 'center', gap: big ? 6 : 8, width: big ? '100%' : undefined }}>
      <IconButton name="shuffle" size={big ? 24 : 19} on={state.shuffle} label={app.t('shuffle')} disabled={!!app.guest} onPress={() => app.press({ op: 'shuffle', on: !state.shuffle })} />
      <IconButton name="previous" size={big ? 32 : 23} label={app.t('previous')} disabled={!current} onPress={() => app.press({ op: 'previous' })} />
      <IconButton name={state.playing ? 'pause' : 'play'} size={big ? 36 : 22} filled label={app.t(state.playing ? 'pause' : 'play')} disabled={!current} onPress={() => app.press({ op: state.playing ? 'pause' : 'play' })} />
      <IconButton name="next" size={big ? 32 : 23} label={app.t('next')} disabled={!current} onPress={() => app.press({ op: 'next' })} />
      <View>
        <IconButton name="repeat" size={big ? 24 : 19} on={state.repeat !== 'none'} label={`${app.t('repeat')}: ${state.repeat}`} disabled={!!app.guest} onPress={() => app.press({ op: 'repeat', value: state.repeat === 'none' ? 'all' : state.repeat === 'all' ? 'one' : 'none' })} />
        {state.repeat === 'one' ? <View pointerEvents="none" style={{ position: 'absolute', right: 4, top: 4 }}><T kind="small" color="accentText" style={{ fontSize: 10, lineHeight: 12 }}>1</T></View> : null}
      </View>
    </View>
  );
}

const PLATFORM_ICON: Record<string, IconName> = { windows: 'devices', macos: 'devices', linux: 'devices', web: 'devices' };

export function DevicesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { app, state } = useNow();
  const me = app.api.session?.device_id;
  const list = [...app.live.devices].sort((a, b) => Number(b.id === me) - Number(a.id === me));
  const [known, setKnown] = useState<Device[]>([]);
  useEffect(() => {
    if (open && app.server.push?.length) app.api.call<Device[]>('GET', '/v1/devices').then(setKnown, () => {});
  }, [app, open]);
  const asleep = app.live.online ? known.filter((d) => d.can_wake && !list.some((l) => l.id === d.id)) : [];
  const wake = (d: Device) => void app.act(async () => {
    await app.api.call('POST', `/v1/devices/${d.id}/wake`);
    app.say(app.t('wakeSent', { name: d.name }));
  });
  return (
    <Sheet open={open} title={app.t('devices')} onClose={onClose}>
      <View>
        {list.map((d) => (
          <MenuItem key={d.id} icon={d.id === state.device_id ? 'volume' : (PLATFORM_ICON[d.platform] ?? 'devices')} on={d.id === state.device_id} label={d.id === me ? `${app.t('thisDevice')} · ${d.name}` : d.name}
            onPress={() => { app.press({ op: 'transfer', device_id: d.id }); onClose(); }} />
        ))}
        {asleep.map((d) => <MenuItem key={d.id} icon="devices" label={app.t('asleep', { name: d.name })} onPress={() => { wake(d); onClose(); }} />)}
      </View>
      {list.length + asleep.length < 2 ? <T color="muted">{app.live.online ? app.t('noDevices') : app.t('offlineHint')}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Volume wide />
      </View>
    </Sheet>
  );
}

function Volume({ wide }: { wide?: boolean }) {
  const { app, state } = useNow();
  const { c } = useLook();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, width: wide ? '100%' : 130 }}>
      <Icon name="volume" size={20} color={c.muted} />
      <Slider label={app.t('volume')} value={state.volume} max={100} step={5} live={false} onChange={(v) => app.press({ op: 'volume', volume: Math.round(v) })} />
    </View>
  );
}

function Elsewhere({ onPress }: { onPress: () => void }) {
  const { app, state } = useNow();
  if (app.guest) return <T kind="small" color="accentText" lines={1}>{app.t('circleOf', { name: app.guest.live.circle?.host ?? '…' })}</T>;
  if (!app.live.online) return <T kind="small" color="muted" lines={1}>{app.t('offline')}</T>;
  if (!state.device_id || app.shown.here || !app.shown.current) return null;
  const name = app.live.devices.find((d) => d.id === state.device_id)?.name;
  return (
    <Pressable role="button" onPress={name ? onPress : () => app.press({ op: 'transfer', device_id: app.api.session!.device_id })}>
      <T kind="small" color="accentText" lines={1}>{name ? app.t('playingOn', { name }) : app.t('playHere')}</T>
    </Pressable>
  );
}

const WHY: Record<string, Key> = { liked: 'whyLiked', artist: 'whyArtist', genre: 'whyGenre', similar: 'whySimilar', mood: 'whyMood', popular: 'whyPopular', forgotten: 'whyForgotten', new: 'whyNew', library: 'whyLibrary' };
function Why() {
  const { app, current } = useNow();
  const reason = app.drift?.on && current ? app.reasons.get(current.ref) : undefined;
  const { c } = useLook();
  if (!reason || !WHY[reason.code]) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Icon name="wave" size={16} color={c.accentText} />
      <T kind="small" color="accentText" lines={1}>{app.t(WHY[reason.code]!, { text: reason.text ?? '' })}</T>
    </View>
  );
}

export function QueueList({ header }: { header?: ReactNode }) {
  const { app, state } = useNow();
  const { c, radius } = useLook();
  const menu = useTrackMenu();
  const at = state.queue.findIndex((q) => q.qid === state.current);
  const rest = at < 0 ? state.queue : state.queue.slice(at + 1);
  const names = new Map(app.shownLive.circle?.members.map((m) => [m.id, m.name]));
  const mayMove = !app.guest || app.guest.live.circle?.reorder;
  return (
    <FlatList
      data={rest} keyExtractor={(q) => q.qid} initialNumToRender={14} contentContainerStyle={{ padding: 14, paddingBottom: 32 }}
      ListHeaderComponent={<View style={{ gap: 6, paddingBottom: 6 }}>{header}{rest.length ? <T kind="label" color="muted" style={{ paddingHorizontal: 6 }}>{app.t('nextUp')}</T> : <T color="muted" style={{ padding: 6 }}>{app.t('emptyList')}</T>}</View>}
      renderItem={({ item, index }) => {
        const t = app.track(item.ref);
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable role="button" aria-label={t?.title} onPress={() => app.press({ op: 'jump', qid: item.qid })} onLongPress={() => menu({ key: item.qid, ref: item.ref })}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, borderRadius: Math.min(radius, 12), backgroundColor: hovered ? c.hover : 'transparent' })}>
              <Cover refs={item.ref} seed={t?.album || `${t?.artist}${t?.title}`} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T kind="label" lines={1}>{t?.title ?? '…'}</T>
                <T kind="small" color="muted" lines={1}>{[t?.artist, item.added_by && names.get(item.added_by)].filter(Boolean).join(' · ')}</T>
              </View>
            </Pressable>
            {mayMove && index > 0 ? <IconButton name="upload" size={17} label={app.t('playNext')} onPress={() => app.press({ op: 'move', qid: item.qid, after: state.current })} /> : null}
            {mayMove || item.added_by === app.guest?.live.circle?.me ? <IconButton name="close" size={17} label={app.t('remove')} onPress={() => app.press({ op: 'remove', qid: item.qid })} /> : null}
          </View>
        );
      }}
    />
  );
}

/** Along the bottom of a computer's window. */
export function PlayerBar({ onQueue, queueOpen }: { onQueue: () => void; queueOpen: boolean }) {
  const { app, current, track, title, artist } = useNow();
  const { c } = useLook();
  const [devices, setDevices] = useState(false);
  return (
    <View role="region" aria-label={title} style={{ height: 92, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 18, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.line }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <Cover refs={current?.ref} seed={track?.album || `${artist}${title}`} size={58} />
        <View style={{ flexShrink: 1, minWidth: 0, gap: 1 }}>
          <T kind="strong" lines={1}>{title}</T>
          <Pressable disabled={!track} onPress={() => track && goToArtist(track.artist_ref, track.artist)}><T kind="small" color="muted" lines={1}>{artist}</T></Pressable>
          <Why />
        </View>
        {current ? <IconButton name={app.isLiked(current.ref) ? 'liked' : 'heart'} size={20} on={app.isLiked(current.ref)} label={app.t('like')} onPress={() => app.toggleLike(current.ref)} /> : null}
      </View>
      <View style={{ flex: 1.3, maxWidth: 620, alignItems: 'center' }}>
        <Controls />
        <Progress />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
        <Elsewhere onPress={() => setDevices(true)} />
        <IconButton name="queue" on={queueOpen} label={app.t('queue')} onPress={onQueue} />
        <IconButton name="devices" on={!app.shown.here && !!app.shown.current} label={app.t('devices')} onPress={() => setDevices(true)} />
        <Volume />
      </View>
      <DevicesSheet open={devices} onClose={() => setDevices(false)} />
    </View>
  );
}

/** Above the tabs of a phone. */
export function MiniPlayer() {
  const { app, state, current, track, title, artist } = useNow();
  const { c, radius } = useLook();
  const [devices, setDevices] = useState(false);
  if (!current) return null;
  return (
    <View style={{ marginHorizontal: 8, marginBottom: 6, borderRadius: Math.min(radius, 18), backgroundColor: c.elevated, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
        <Pressable role="button" aria-label={`${title}, ${artist}`} onPress={() => router.push('/player')} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}>
          <Cover refs={current.ref} seed={track?.album || `${artist}${title}`} size={42} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T kind="label" lines={1}>{title}</T>
            {!app.shown.here || app.guest || !app.live.online ? <Elsewhere onPress={() => setDevices(true)} /> : <T kind="small" color="muted" lines={1}>{artist}</T>}
          </View>
        </Pressable>
        <IconButton name="devices" size={20} on={!app.shown.here} label={app.t('devices')} onPress={() => setDevices(true)} />
        <IconButton name={state.playing ? 'pause' : 'play'} size={24} tint={c.text} label={app.t(state.playing ? 'pause' : 'play')} onPress={() => app.press({ op: state.playing ? 'pause' : 'play' })} />
      </View>
      <Line />
      <DevicesSheet open={devices} onClose={() => setDevices(false)} />
    </View>
  );
}
function Line() {
  useTick(1000);
  const { app, track } = useNow();
  const { c } = useLook();
  return <View style={{ height: 2.5, backgroundColor: c.accent, width: `${Math.min(100, (app.shown.position() / (track?.duration_ms || 1)) * 100)}%` }} />;
}

/** The whole screen of a phone. */
export function NowPlaying() {
  const { app, current, track, title, artist } = useNow();
  const { c } = useLook();
  const { width } = useWide();
  const insets = useSafeAreaInsets();
  const menu = useTrackMenu();
  const [page, setPage] = useState<'track' | 'queue'>('track');
  const [devices, setDevices] = useState(false);
  const size = Math.min(width - 56, 420);
  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}>
        <IconButton name="down" size={26} label={app.t('close')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View style={{ flex: 1, alignItems: 'center' }}>{page === 'queue' ? <T kind="strong">{app.t('queue')}</T> : app.drift?.on ? <T kind="label" color="muted">{app.t('drift')}</T> : null}</View>
        <IconButton name="more" size={24} label={app.t('more')} disabled={!current} onPress={() => current && menu({ key: current.qid, ref: current.ref })} />
      </View>
      {page === 'queue' ? <View style={{ flex: 1 }}><QueueList /></View> : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <Cover refs={current?.ref} seed={track?.album || `${artist}${title}`} size={size} />
        </View>
      )}
      <View style={{ paddingHorizontal: 28, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T kind="title" lines={1}>{title}</T>
            <Pressable disabled={!track} onPress={() => track && goToArtist(track.artist_ref, track.artist)}><T color="muted" lines={1}>{artist}</T></Pressable>
            <Why />
          </View>
          {current ? <IconButton name={app.isLiked(current.ref) ? 'liked' : 'heart'} size={28} on={app.isLiked(current.ref)} label={app.t('like')} onPress={() => app.toggleLike(current.ref)} /> : null}
        </View>
        <Progress />
        <Controls big />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <IconButton name="devices" on={!app.shown.here} label={app.t('devices')} onPress={() => setDevices(true)} />
            <Elsewhere onPress={() => setDevices(true)} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            <IconButton name="people" on={!!app.shownLive.circle} label={app.t('circle')} onPress={() => router.push('/circle')} />
            <IconButton name="queue" on={page === 'queue'} label={app.t('queue')} onPress={() => setPage(page === 'queue' ? 'track' : 'queue')} />
          </View>
        </View>
      </View>
      <DevicesSheet open={devices} onClose={() => setDevices(false)} />
    </View>
  );
}

/** "A Circle is near": the way in for a passenger who has just opened the app. */
export function NearbyCircle() {
  const app = useApp();
  const { c, radius } = useLook();
  const { near } = app;
  if (!near) return null;
  return (
    <View role="alert" style={{ margin: 8, padding: 14, gap: 10, borderRadius: radius, backgroundColor: c.elevated, borderWidth: 1, borderColor: c.accent, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
      <T kind="strong" style={{ flex: 1, minWidth: 160 }}>{app.t('nearbyCircle', { name: near.host })}</T>
      <Button kind="main" label={app.t('enter')} onPress={() => void app.act(async () => { await app.joinCircle(near.code); router.push('/circle'); })} />
      <IconButton name="close" label={app.t('close')} onPress={() => app.dismissNear()} />
    </View>
  );
}

export function CircleRequests() {
  const app = useApp();
  const { c, radius } = useLook();
  const asking = app.phase === 'in' ? (app.live.circle?.members.filter((m) => !m.approved && m.online) ?? []) : [];
  if (app.guest || asking.length === 0) return null;
  const m = asking[0]!;
  const answer = (op: 'accept' | 'remove') => () => void app.act(() => app.live.host({ op, member: m.id }));
  return (
    <View role="alert" style={{ margin: 8, padding: 14, gap: 10, borderRadius: radius, backgroundColor: c.elevated, borderWidth: 1, borderColor: c.accent, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
      <T kind="strong" style={{ flex: 1, minWidth: 160 }}>{app.t('circleAsk', { name: m.name })}</T>
      <Button kind="main" label={app.t('letIn')} onPress={answer('accept')} />
      <Button label={app.t('refuse')} onPress={answer('remove')} />
    </View>
  );
}
