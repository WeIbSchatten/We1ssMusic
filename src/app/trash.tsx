import { View } from 'react-native';

import { Page } from '@/components/Shell';
import { Button, Empty, T } from '@/components/ui';
import { useApp } from '@/services/hooks';

export default function Trash() {
  const app = useApp();
  const files = [...app.library.state.tracks.values()].filter((t) => t.deleted && t.state !== 'uploading');
  return (
    <Page title={app.t('trash')} back>
      <T color="muted">{app.t('trashHint')}</T>
      {files.length === 0 ? <Empty icon="trash" title={app.t('emptyList')} /> : files.map((t) => (
        <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T kind="strong" lines={1}>{t.title || t.file_name}</T>
            <T kind="small" color="muted" lines={1}>{t.artist}</T>
          </View>
          <Button label={app.t('restore')} onPress={() => app.change({ op: 'track.restore', target: t.id })} />
        </View>
      ))}
    </Page>
  );
}
