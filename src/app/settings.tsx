import Constants from 'expo-constants';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';

import { useLook, useWide } from '@/components/look';
import { Page } from '@/components/Shell';
import { Button, Chips, Field, IconButton, MenuItem, Sheet, T, Toggle } from '@/components/ui';
import { size } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { files } from '@/services/files';
import { useApp } from '@/services/hooks';

interface Device { id: string; name: string; platform: string; current: boolean; last_seen_at: string }

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { c, radius } = useLook();
  return (
    <View style={{ gap: 10 }}>
      <T kind="heading">{title}</T>
      <View style={{ padding: 18, gap: 12, borderRadius: radius + 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>{children}</View>
    </View>
  );
}

export default function Settings() {
  const app = useApp();
  const { c } = useLook();
  const { wide } = useWide();
  const [devices, setDevices] = useState<Device[]>([]);
  const [name, setName] = useState(app.me?.name ?? '');
  const [leaving, setLeaving] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    void app.refreshMe();
    app.api.call<Device[]>('GET', '/v1/devices').then(setDevices, () => {});
  }, [app]);
  const { me } = app;
  if (!me) return null;
  const patch = (body: object) => void app.act(async () => { await app.api.call('PATCH', '/v1/me', body); await app.refreshMe(); });
  const quality = [{ id: 'low', label: app.t('qualityLow') }, { id: 'high', label: app.t('qualityHigh') }, { id: 'original', label: app.t('qualityOriginal') }];
  const share = Math.min(1, me.used_bytes / me.quota_bytes);
  return (
    <Page title={app.t('settings')} back={!wide}>
      <View style={{ gap: 26, maxWidth: 720, width: '100%' }}>
        <Group title={app.t('account')}>
          <T color="muted">{me.email} · {app.t(me.region === 'ru' ? 'regionRu' : 'regionEu')}</T>
          <Field label={app.t('name')} value={name} onChangeText={setName} maxLength={60} onBlur={() => name.trim() && name !== me.name && patch({ name })} />
          <T kind="label" color="muted">{app.t('language')}</T>
          <Chips options={[{ id: 'ru', label: 'Русский' }, { id: 'en', label: 'English' }]} value={app.lang} onChange={(lang: Lang) => { app.speak(lang); patch({ lang }); }} />
        </Group>
        <Group title={app.t('theme')}>
          <MenuItem icon="brush" label={app.t('themes')} onPress={() => router.push('/themes')} />
        </Group>
        <Group title={app.t('storage')}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T>{app.t('cloud')}</T>
            <T color="muted">{app.t('used', { used: size(me.used_bytes, app.lang), total: size(me.quota_bytes, app.lang) })}</T>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.line }}><View style={{ height: 6, borderRadius: 3, width: `${share * 100}%`, backgroundColor: share > 0.9 ? c.danger : c.accent }} /></View>
          {files.canDownload ? (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T>{app.t('onDevice')}</T><T color="muted">{size(app.downloads.bytes, app.lang)}</T></View>
              {app.downloads.saved.size || app.downloads.pins.size ? <Button label={app.t('clearDownloads')} onPress={() => void app.act(async () => { for (const pin of [...app.downloads.pins]) await app.downloads.setPin(pin, false); })} /> : null}
            </>
          ) : null}
          <MenuItem icon="trash" label={app.t('trash')} onPress={() => router.push('/trash')} />
          <MenuItem icon="download" label={app.t('transfer')} onPress={() => router.push('/transfer')} />
        </Group>
        <Group title={app.t('quality')}>
          <Chips options={quality} value={app.setting('quality', 'high')} onChange={(v) => app.set('quality', v)} />
          {files.canDownload ? <><T kind="label" color="muted">{app.t('downloadQuality')}</T><Chips options={quality} value={app.setting('downloadQuality', 'high')} onChange={(v) => app.set('downloadQuality', v)} /></> : null}
        </Group>
        <Group title={app.t('drift')}>
          <Toggle label={app.t('history')} hint={app.t('historyHint')} value={app.setting('history', true)} onChange={(v) => app.set('history', v)} />
          <Button label={app.t('clearHistory')} onPress={() => void app.act(async () => { await app.api.call('DELETE', '/v1/plays'); app.say(app.t('done')); })} />
        </Group>
        <Group title={app.t('signedIn')}>
          {devices.map((d) => (
            <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
              <View style={{ flex: 1 }}><T kind="strong">{d.name}</T><T kind="small" color="muted">{d.current ? app.t('thisDevice') : new Date(d.last_seen_at).toLocaleString(app.lang)}</T></View>
              {d.current ? null : <IconButton name="close" label={`${app.t('signOut')}: ${d.name}`} onPress={() => void app.act(async () => { await app.api.call('DELETE', `/v1/devices/${d.id}`); setDevices(devices.filter((x) => x.id !== d.id)); })} />}
            </View>
          ))}
        </Group>
        <Group title={app.t('studio')}>
          <MenuItem icon="star" label={app.t('studio')} onPress={() => router.push('/studio')} />
          {me.moderator ? <MenuItem icon="flag" label={app.t('moderation')} onPress={() => router.push('/moderation')} /> : null}
        </Group>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Button label={app.t('signOut')} onPress={() => setLeaving(true)} />
          <Button kind="danger" label={app.t('deleteAccount')} onPress={() => setConfirm('')} />
        </View>
        <T kind="small" color="muted">{app.t('version', { v: Constants.expoConfig?.version ?? '' })}</T>
      </View>
      <Sheet open={leaving} title={app.t('signOut')} onClose={() => setLeaving(false)}>
        <T color="muted">{app.t('signOutText')}</T>
        <Button kind="danger" label={app.t('signOut')} onPress={() => void app.leave()} />
      </Sheet>
      <Sheet open={confirm !== null} title={app.t('deleteAccount')} onClose={() => setConfirm(null)}>
        <T color="muted">{app.t('deleteText')}</T>
        <Field label={app.t('email')} value={confirm ?? ''} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} inputMode="email" />
        <Button kind="danger" disabled={confirm?.trim().toLowerCase() !== me.email} label={app.t('deleteAccount')} onPress={() => void app.act(async () => { await app.api.call('DELETE', '/v1/me', { confirm }); await app.leave(false); })} />
      </Sheet>
    </Page>
  );
}
