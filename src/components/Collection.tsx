import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover } from '@/components/Cover';
import { useLook, useWide } from '@/components/look';
import { PageTop } from '@/components/Shell';
import { Button, IconButton, T } from '@/components/ui';
import { time } from '@/lib/format';
import { files } from '@/services/files';
import type { Pin } from '@/services/downloads';
import { useApp } from '@/services/hooks';

/** The head of a playlist, an album or the liked tracks. */
export function CollectionTop({ title, note, seed, cover, refs, pin, round, children }: { title: string; note?: string; seed: string; cover?: string; refs: string[]; pin?: Pin; round?: boolean; children?: ReactNode }) {
  const app = useApp();
  const { c } = useLook();
  const { wide } = useWide();
  const insets = useSafeAreaInsets();
  const playable = refs.filter(Boolean);
  const length = playable.reduce((sum, r) => sum + (app.track(r)?.duration_ms ?? 0), 0);
  const pinned = !!pin && app.downloads.pins.has(pin);
  const left = pinned ? [...app.downloads.wanted()].filter((r) => !app.downloads.saved.has(r)).length : 0;
  const shuffle = () => {
    app.play([...playable].sort(() => Math.random() - 0.5));
  };
  return (
    <View style={{ gap: 18, paddingTop: (wide ? 16 : 6) + insets.top, paddingBottom: 14, paddingHorizontal: 4 }}>
      <PageTop back />
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'flex-end' : 'center', gap: 22 }}>
        <Cover refs={cover} seed={seed} size={wide ? 190 : 200} round={round} />
        <View style={{ flex: wide ? 1 : undefined, gap: 6, alignItems: wide ? 'flex-start' : 'center' }}>
          <T kind="hero" lines={3} style={{ textAlign: wide ? 'left' : 'center' }}>{title}</T>
          {note ? <T color="muted" style={{ textAlign: wide ? 'left' : 'center' }}>{note}</T> : null}
          <T kind="small" color="muted">{[app.t('nTracks', { n: refs.length }), length ? time(length) : ''].filter(Boolean).join(' · ')}</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center', flexWrap: 'wrap', gap: 8 }}>
        <Button kind="main" icon="play" disabled={!playable.length} label={app.t('play')} onPress={() => app.play(playable)} />
        <IconButton name="shuffle" size={23} disabled={!playable.length} label={app.t('shuffle')} onPress={shuffle} />
        <IconButton name="queue" size={23} disabled={!playable.length} label={app.t('addToQueue')} onPress={() => app.enqueue(playable)} />
        {pin && files.canDownload ? <IconButton name={pinned && !left ? 'check' : 'download'} size={23} on={pinned} tint={pinned && !left ? c.good : undefined} label={app.t('keepOffline')} onPress={() => void app.downloads.setPin(pin, !pinned)} /> : null}
        {children}
      </View>
      {left > 0 ? <T kind="small" color="accentText" style={{ textAlign: wide ? 'left' : 'center' }}>{app.t('downloading', { n: left })}</T> : null}
    </View>
  );
}
