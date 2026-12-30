import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { nearby } from 'nearby';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { useLook, useWide } from '@/components/look';
import { QR } from '@/components/QR';
import { Page } from '@/components/Shell';
import { copyText } from '@/components/tracks';
import { Button, Chips, Field, IconButton, MenuItem, Sheet, T, Toggle } from '@/components/ui';
import type { Track } from '@/data/types';
import type { CircleCommand } from '@/player/live';
import type { Circle, CircleRules } from '@/player/types';
import { SITE } from '@/services/config';
import { useApp } from '@/services/hooks';

const address = (code: string) => `${SITE}/circle?code=${code}`;
const pretty = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`;
const rulesOf = (c: Circle): CircleRules => ({ remote: c.remote, open_library: c.open_library, skip: c.skip, reorder: c.reorder, volume: c.volume, auto_accept: c.auto_accept });

function Nearby() {
  const app = useApp();
  return nearby.available ? <Toggle label={app.t('nearbyFind')} hint={app.t('nearbyHint')} value={app.nearbyOn} onChange={(on) => void app.act(() => app.setNearby(on))} /> : null;
}

function Members({ circle, onRemove }: { circle: Circle; onRemove?: (id: string) => void }) {
  const app = useApp();
  const { c } = useLook();
  const row = (id: string, name: string, note: string, online: boolean, remove?: () => void) => (
    <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: online ? c.accentSoft : c.hover, alignItems: 'center', justifyContent: 'center' }}><T kind="strong" color={online ? 'accentText' : 'muted'}>{[...name][0]?.toUpperCase() ?? '?'}</T></View>
      <View style={{ flex: 1, minWidth: 0 }}><T kind="strong" lines={1}>{name}</T>{note ? <T kind="small" color="muted">{note}</T> : null}</View>
      {remove ? <IconButton name="close" size={18} label={`${app.t('remove')}: ${name}`} onPress={remove} /> : null}
    </View>
  );
  return (
    <View>
      <T kind="heading">{app.t('members')}</T>
      {row('host', circle.host, app.t('host'), circle.host_online)}
      {circle.members.filter((m) => m.approved).map((m) => row(m.id, m.name, m.online ? '' : app.t('offline'), m.online, onRemove && (() => onRemove(m.id))))}
    </View>
  );
}

function Host({ circle }: { circle: Circle }) {
  const app = useApp();
  const { wide } = useWide();
  const tell = (c: CircleCommand) => void app.act(() => app.live.host(c));
  const [auto, setAuto] = useState(false);
  const set = (change: Partial<CircleRules>) => tell({ op: 'update', ...rulesOf(circle), auto_accept: auto, ...change });
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 32 }}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <QR text={address(circle.code)} label={app.t('circleCode')} />
        <T kind="hero" style={{ letterSpacing: 4 }}>{pretty(circle.code)}</T>
        <Button icon="share" label={app.t('share')} onPress={() => void copyText(address(circle.code)).then(() => app.say(app.t('copied')))} />
      </View>
      <View style={{ flex: wide ? 1 : undefined, gap: 16 }}>
        <Chips options={[{ id: 'near', label: app.t('near') }, { id: 'remote', label: app.t('remote') }]} value={circle.remote ? 'remote' : 'near'} onChange={(v) => set({ remote: v === 'remote' })} />
        <T kind="small" color="muted">{app.t(circle.remote ? 'remoteHint' : 'nearHint')}</T>
        <View>
          {circle.remote ? null : <Toggle label={app.t('openLibrary')} value={circle.open_library} onChange={(v) => set({ open_library: v })} />}
          <Nearby />
          <Toggle label={app.t('guestSkip')} value={circle.skip} onChange={(v) => set({ skip: v })} />
          <Toggle label={app.t('guestReorder')} value={circle.reorder} onChange={(v) => set({ reorder: v })} />
          <Toggle label={app.t('guestVolume')} value={circle.volume} onChange={(v) => set({ volume: v })} />
          <Toggle label={app.t('autoAccept')} value={auto} onChange={(v) => { setAuto(v); set({ auto_accept: v }); }} />
        </View>
        <Members circle={circle} onRemove={(member) => tell({ op: 'remove', member })} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Button kind="danger" label={app.t('circleEnd')} onPress={() => tell({ op: 'end' })} />
          <Button kind="quiet" label={app.t('forgetGuests')} onPress={() => { tell({ op: 'forget' }); app.say(app.t('done')); }} />
        </View>
      </View>
    </View>
  );
}

function Guest() {
  const app = useApp();
  const { live, code } = app.guest!;
  const { circle } = live;
  const [text, setText] = useState('');
  const [found, setFound] = useState<Pick<Track, 'ref' | 'title' | 'artist'>[] | null>(null);
  useEffect(() => {
    if (!circle?.open_library || circle.remote) return;
    let on = true;
    const id = setTimeout(() => live.search(text.trim()).then((f) => on && setFound(f), () => {}), 300);
    return () => { on = false; clearTimeout(id); };
  }, [live, circle?.open_library, circle?.remote, text]);
  return (
    <View style={{ gap: 18, maxWidth: 640 }}>
      <T kind="title">{circle ? app.t('circleOf', { name: circle.host }) : pretty(code)}</T>
      {live.waiting || !circle ? <T color="muted">{app.t(live.waiting ? 'circleWaiting' : 'offline')}</T> : null}
      {circle && !circle.host_online ? <T color="danger">{app.t('hostAway')}</T> : null}
      {circle?.open_library && !circle.remote ? (
        <View style={{ gap: 8 }}>
          <Field label={app.t('hostLibrary')} value={text} onChangeText={setText} placeholder={app.t('searchHint')} autoCorrect={false} />
          {found?.slice(0, 30).map((t) => <MenuItem key={t.ref} icon="plus" label={[t.title, t.artist].filter(Boolean).join(' — ')} onPress={() => app.enqueue([t.ref])} />)}
        </View>
      ) : null}
      {circle ? <Members circle={circle} /> : null}
      <View style={{ flexDirection: 'row' }}><Button kind="danger" label={app.t('circleLeave')} onPress={() => app.leaveCircle()} /></View>
    </View>
  );
}

export default function CircleScreen() {
  const app = useApp();
  const { c, radius } = useLook();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(params.code ?? '');
  const [scan, setScan] = useState(false);
  const [permission, ask] = useCameraPermissions();
  const join = (value: string) => void app.act(() => app.joinCircle(value));
  const { circle } = app.live;
  if (app.guest) return <Page title={app.t('circle')}><Guest /></Page>;
  if (circle) return <Page title={app.t('circle')}><Host circle={circle} /></Page>;
  const box = { padding: 20, gap: 14, borderRadius: radius + 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line } as const;
  return (
    <Page title={app.t('circle')}>
      <T color="muted">{app.t('circleHint')}</T>
      <View style={[box, { maxWidth: 520 }]}>
        <Button kind="main" icon="people" disabled={!app.live.online} label={app.t('circleStart')} onPress={() => void app.act(() => app.live.host({ op: 'start' }))} />
      </View>
      <View style={[box, { maxWidth: 520 }]}>
        <Field label={app.t('circleCode')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={9} placeholder="E234 567" onSubmitEditing={() => join(code)} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Button kind="main" disabled={code.replace(/[\s-]/g, '').length !== 7 || !app.live.online} label={app.t('circleJoin')} onPress={() => join(code)} />
          {Platform.OS === 'web' ? null : <Button icon="scan" label={app.t('scan')} onPress={() => void (permission?.granted ? Promise.resolve(permission) : ask()).then((p) => p.granted && setScan(true))} />}
        </View>
      </View>
      <View style={{ maxWidth: 520 }}><Nearby /></View>
      <Sheet open={scan} title={app.t('scan')} onClose={() => setScan(false)}>
        <CameraView style={{ height: 320, borderRadius: radius, overflow: 'hidden' }} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            const found = /[?&]code=([ER][0-9A-Z]{6})\b/.exec(data)?.[1];
            if (!found) return;
            setScan(false);
            join(found);
          }} />
      </Sheet>
    </Page>
  );
}
