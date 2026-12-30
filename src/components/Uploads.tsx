import { useState } from 'react';
import { View } from 'react-native';

import { useLook } from '@/components/look';
import { Button, IconButton, Sheet, T } from '@/components/ui';
import { errorKey } from '@/lib/i18n';
import { files } from '@/services/files';
import type { Picked } from '@/services/files.types';
import { useApp } from '@/services/hooks';

export function UploadSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const app = useApp();
  const { c } = useLook();
  const [ask, setAsk] = useState<Picked[] | null>(null);
  const { uploads } = app;
  const choose = () => void app.act(async () => {
    const picked = await files.pick();
    if (picked.length === 0) return;
    if (app.setting('rights', false)) uploads.add(picked);
    else setAsk(picked);
  });
  if (ask) {
    return (
      <Sheet open={open} title={app.t('rightsTitle')} onClose={() => setAsk(null)}>
        <T color="muted">{app.t('rightsText')}</T>
        <Button kind="main" label={app.t('rightsYes')} onPress={() => { app.set('rights', true); uploads.add(ask); setAsk(null); }} />
        <Button label={app.t('cancel')} onPress={() => setAsk(null)} />
      </Sheet>
    );
  }
  return (
    <Sheet open={open} title={app.t('upload')} onClose={onClose}>
      <T color="muted">{app.t('uploadHint')}</T>
      <Button kind="main" icon="upload" label={app.t('chooseFile')} onPress={choose} />
      {uploads.list.map((u, i) => (
        <View key={i} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T kind="strong" lines={1}>{u.name}</T>
              <T kind="small" color={u.state === 'failed' ? 'danger' : 'muted'}>{u.state === 'failed' ? app.t(errorKey(u.error ?? '')) : app.t(u.state)}</T>
            </View>
            {u.state === 'failed' && u.error !== 'unsupported_format' ? <IconButton name="repeat" label={app.t('retry')} onPress={() => uploads.retry(u)} /> : null}
          </View>
          {u.state === 'sending' ? <View style={{ height: 4, borderRadius: 2, backgroundColor: c.line }}><View style={{ height: 4, borderRadius: 2, backgroundColor: c.accent, width: `${Math.max(4, u.share * 100)}%` }} /></View> : null}
        </View>
      ))}
    </Sheet>
  );
}
