import { View } from 'react-native';

import { Drawn } from '@/components/Cover';
import { Icon } from '@/components/icons';
import { LookProvider, useLook } from '@/components/look';
import { T } from '@/components/ui';
import { useApp } from '@/services/hooks';
import type { Theme } from '@/theme/schema';

function Inside() {
  const app = useApp();
  const { c, radius } = useLook();
  return (
    <View aria-hidden style={{ borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: c.line, backgroundColor: c.background }}>
      <View style={{ padding: 14, gap: 10 }}>
        <T kind="heading">{app.t('home')}</T>
        {[0, 1].map((i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, borderRadius: Math.min(radius, 12), backgroundColor: i ? 'transparent' : c.accentSoft }}>
            <View style={{ borderRadius: Math.min(radius, 8), overflow: 'hidden' }}><Drawn seed={`preview${i}`} size={36} /></View>
            <View style={{ flex: 1 }}>
              <T kind="label" color={i ? 'text' : 'accentText'}>{app.t('title')}</T>
              <T kind="small" color="muted">{app.t('artist')}</T>
            </View>
            <Icon name="heart" size={18} color={c.muted} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.line }}>
        <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: c.line }}><View style={{ width: '45%', height: 4, borderRadius: 2, backgroundColor: c.accent }} /></View>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.accent2, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={17} color={c.onAccent2} /></View>
      </View>
    </View>
  );
}

/** How the screens will look, whatever theme is on now. */
export const ThemePreview = ({ theme }: { theme: Theme }) => <LookProvider theme={theme}><Inside /></LookProvider>;
