import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Platform, View } from 'react-native';

import type { ThemeChoice } from '@/components/look';
import { Page } from '@/components/Shell';
import { ThemePreview } from '@/components/ThemePreview';
import { Button, Empty, T } from '@/components/ui';
import { newId } from '@/lib/ids';
import { useApp } from '@/services/hooks';
import { problems } from '@/theme/builtin';
import { unpackTheme } from '@/theme/share';

/** Somebody's theme from a link: shown first, saved only if the person wants it. */
export default function ThemeLink() {
  const app = useApp();
  const address = Linking.useURL();
  const code = (Platform.OS === 'web' ? window.location.hash : (address ?? '').replace(/^[^#]*/, '')).slice(1);
  const theme = unpackTheme(code);
  if (!theme) return <Empty icon="brush" title={app.t('themeInvalid')} />;
  const save = () => {
    const id = newId(app.me!.region);
    app.change({ op: 'entry.put', kind: 'theme', key: id, value: theme }, { op: 'entry.put', kind: 'setting', key: 'look', value: { mode: 'fixed', id, night: 'dark' } satisfies ThemeChoice });
    router.replace('/themes');
  };
  return (
    <Page title={theme.name} back>
      <View style={{ width: '100%', maxWidth: 420, gap: 14 }}>
        <ThemePreview theme={theme} />
        {problems(theme).length ? <T kind="small" color="danger">{app.t('hardToRead', { what: app.t('cText').toLowerCase() })}</T> : null}
        <Button kind="main" label={app.t(app.phase === 'in' ? 'saveTheme' : 'signIn')} onPress={app.phase === 'in' ? save : () => router.replace('/')} />
      </View>
    </Page>
  );
}
