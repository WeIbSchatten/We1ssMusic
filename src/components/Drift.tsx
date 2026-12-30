import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useLook } from '@/components/look';
import { Button, Chips, IconButton, Sheet, Slider, T } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { type DriftSettings, defaultDrift } from '@/services/app';
import { useApp } from '@/services/hooks';
import { mix } from '@/theme/color';

/** The first thing on the home screen: one press and the music does not end. */
export function DriftCard() {
  const app = useApp();
  const { c, radius } = useLook();
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const saved = { ...defaultDrift, ...app.setting<Partial<DriftSettings>>('drift', {}) };
  const on = !!app.drift?.on;
  const start = async () => {
    setBusy(true);
    await app.act(() => app.startDrift(saved));
    setBusy(false);
  };
  const toggle = () => (on ? app.press({ op: app.player.state.playing ? 'pause' : 'play' }) : void start());
  const waves = [
    ['M0 96C80 40 150 40 240 92S420 150 520 84S720 36 800 88V200H0Z', 0.35], ['M0 122C90 80 180 84 270 124S450 168 560 116S720 84 800 122V200H0Z', 0.55], ['M0 150C110 118 200 124 300 152S500 176 600 146S740 128 800 150V200H0Z', 1],
  ] as const;
  return (
    <View style={{ borderRadius: radius + 8, overflow: 'hidden', backgroundColor: mix(c.accent, '#000000', 0.35), minHeight: 230 }}>
      <Svg aria-hidden style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} width="100%" height="100%" viewBox="0 0 800 200" preserveAspectRatio="none">
        {waves.map(([d, o]) => <Path key={d} d={d} fill={c.accent} opacity={o} />)}
      </Svg>
      <View style={{ flex: 1, padding: 24, justifyContent: 'space-between', gap: 24 }}>
        <View style={{ gap: 2 }}>
          <T kind="hero" style={{ color: '#ffffff' }}>{app.t('drift')}</T>
          <T style={{ color: '#ffffff', opacity: 0.85 }}>{app.t('driftHint')}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Button icon={on && app.player.state.playing ? 'pause' : 'play'} busy={busy} label={app.t(on && app.player.state.playing ? 'pause' : 'driftStart')} onPress={toggle} style={{ backgroundColor: c.background, paddingHorizontal: 26 }} />
          <View style={{ borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.28)' }}><IconButton name="sliders" tint="#ffffff" label={app.t('driftSetup')} onPress={() => setSetup(true)} /></View>
        </View>
      </View>
      {setup ? <Setup start={saved} onClose={() => setSetup(false)} /> : null}
    </View>
  );
}

function Setup({ start, onClose }: { start: DriftSettings; onClose: () => void }) {
  const app = useApp();
  const [s, set] = useState(start);
  const options = (ids: string[]) => [{ id: '', label: app.t('any') }, ...ids.map((id) => ({ id, label: app.t(id as Key) }))];
  const save = () => {
    app.set('drift', s);
    onClose();
    void app.act(() => app.startDrift(s));
  };
  return (
    <Sheet open title={app.t('drift')} onClose={onClose}>
      <T kind="label" color="muted">{app.t('mood')}</T>
      <Chips options={options(['calm', 'happy', 'energetic', 'sad'])} value={s.mood} onChange={(mood) => set({ ...s, mood, activity: '' })} />
      <T kind="label" color="muted">{app.t('activity')}</T>
      <Chips options={options(['focus', 'workout', 'road', 'sleep'])} value={s.activity} onChange={(activity) => set({ ...s, activity, mood: '' })} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T kind="label" color="muted">{app.t('familiar')}</T>
        <T kind="label" color="muted">{app.t('newMusic')}</T>
      </View>
      <View style={{ height: 28 }}><Slider label={app.t('newMusic')} value={s.novelty * 100} max={100} onChange={(v) => set({ ...s, novelty: Math.round(v) / 100 })} /></View>
      <T kind="label" color="muted">{app.t('sources')}</T>
      <Chips many options={[{ id: 'lib', label: app.t('srcLib') }, { id: 'audius', label: app.t('srcAudius') }, { id: 'artist', label: app.t('srcArtist') }]} value={s.sources.length ? s.sources : ['lib', 'audius', 'artist']}
        onChange={(id) => {
          const now = s.sources.length ? s.sources : ['lib', 'audius', 'artist'];
          const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
          if (next.length) set({ ...s, sources: next.length === 3 ? [] : next });
        }} />
      <Button kind="main" icon="play" label={app.t('driftStart')} onPress={save} />
    </Sheet>
  );
}

export const GENRES = ['Electronic', 'Rock', 'Hip-Hop/Rap', 'Pop', 'House', 'Techno', 'Alternative', 'Metal', 'Jazz', 'Classical', 'R&B/Soul', 'Ambient', 'Lo-Fi', 'Folk', 'Drum & Bass', 'Trap', 'Punk', 'Reggae', 'Blues', 'Soundtrack'];

export function GenrePicker({ onDone }: { onDone: () => void }) {
  const app = useApp();
  const { c, radius } = useLook();
  const [picked, setPicked] = useState<string[]>([]);
  const send = () => void app.act(async () => {
    await app.api.call('POST', '/v1/wave/genres', { genres: picked });
    app.set('genres', picked);
    onDone();
  });
  return (
    <View style={{ gap: 14, padding: 20, borderRadius: radius + 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
      <View>
        <T kind="heading">{app.t('pickGenres')}</T>
        <T color="muted">{app.t('pickGenresHint')}</T>
      </View>
      <Chips many options={GENRES.map((g) => ({ id: g, label: g }))} value={picked} onChange={(g) => setPicked(picked.includes(g) ? picked.filter((x) => x !== g) : [...picked, g])} />
      <View style={{ flexDirection: 'row' }}><Button kind="main" disabled={picked.length === 0} label={app.t('done')} onPress={send} /></View>
    </View>
  );
}
