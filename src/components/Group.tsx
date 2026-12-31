import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useLook } from '@/components/look';
import { T } from '@/components/ui';

/** A titled card of the settings. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  const { c, radius } = useLook();
  return (
    <View style={{ gap: 10 }}>
      <T kind="heading">{title}</T>
      <View style={{ padding: 18, gap: 12, borderRadius: radius + 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>{children}</View>
    </View>
  );
}
