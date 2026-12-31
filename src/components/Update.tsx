import { useState } from 'react';
import { View } from 'react-native';

import { Group } from '@/components/Group';
import { useLook } from '@/components/look';
import { Button, IconButton, T } from '@/components/ui';
import { useApp } from '@/services/hooks';

/** One line at the bottom of the window. It can be put off until the next start. */
export function UpdateBar() {
  const app = useApp();
  const { c, radius } = useLook();
  const [later, setLater] = useState('');
  const { update } = app;
  if (!update || update.phase === 'loading' || later === update.version) return null;
  return (
    <View role="status" style={{ margin: 8, padding: 12, gap: 10, borderRadius: radius, backgroundColor: c.elevated, borderWidth: 1, borderColor: c.accent, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
      <T kind="strong" style={{ flex: 1, minWidth: 160 }}>{app.t('updateReady', { v: update.version })}</T>
      <Button kind="main" label={app.t(update.phase === 'page' ? 'updatePage' : 'updateNow')} onPress={() => void app.act(() => app.installUpdate())} />
      <IconButton name="close" label={app.t('close')} onPress={() => setLater(update.version)} />
    </View>
  );
}

export function UpdateGroup() {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const { update } = app;
  return (
    <Group title="We1ssMusic">
      {update?.phase === 'loading' ? <T color="muted">{app.t('updateLoading', { v: update.version })}</T> : update ? (
        <>
          <T>{app.t('updateReady', { v: update.version })}</T>
          <Button kind="main" label={app.t(update.phase === 'page' ? 'updatePage' : 'updateNow')} onPress={() => void app.act(() => app.installUpdate())} />
        </>
      ) : (
        <Button busy={busy} label={app.t('updateCheck')} onPress={() => { setBusy(true); void app.act(() => app.checkUpdate()).finally(() => setBusy(false)); }} />
      )}
    </Group>
  );
}
