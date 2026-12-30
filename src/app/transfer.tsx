import { useState } from 'react';

import { Page } from '@/components/Shell';
import { Button, T } from '@/components/ui';
import { files } from '@/services/files';
import { useApp } from '@/services/hooks';

export default function Transfer() {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const send = async () => {
    const file = await app.act(() => files.pickOne(['.zip', '.json', '.csv', '.m3u', '.m3u8']));
    if (!file) return;
    setBusy(true);
    await app.act(async () => {
      const r = await app.api.call<{ playlists: number; tracks: number }>('POST', `/v1/imports?name=${encodeURIComponent(file.name)}`, file.bytes);
      setDone(app.t('transferDone', { lists: r.playlists, tracks: r.tracks }));
      await app.sync();
    });
    setBusy(false);
  };
  return (
    <Page title={app.t('transfer')} back>
      <T color="muted" style={{ maxWidth: 560 }}>{app.t('transferHint')}</T>
      <Button kind="main" icon="upload" busy={busy} label={app.t('chooseFile')} onPress={() => void send()} style={{ alignSelf: 'flex-start' }} />
      {done ? <T kind="strong" color="good">{done}</T> : null}
    </Page>
  );
}
