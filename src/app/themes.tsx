import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { type ThemeChoice, defaultChoice, useLook, useWide } from '@/components/look';
import { QR } from '@/components/QR';
import { Page } from '@/components/Shell';
import { ThemePreview } from '@/components/ThemePreview';
import { copyText } from '@/components/tracks';
import { Button, Chips, Empty, Field, IconButton, Sheet, Slider, T } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { newId } from '@/lib/ids';
import { SITE } from '@/services/config';
import { useApp } from '@/services/hooks';
import { BUILTIN, problems, repaired } from '@/theme/builtin';
import { fromHsl, toHsl } from '@/theme/color';
import { type Base, COLOR_NAMES, type ColorName, MAX_NAME, MAX_RADIUS, type Theme, parseTheme } from '@/theme/schema';
import { packTheme } from '@/theme/share';

const NAMES: Record<ColorName, Key> = { background: 'cBackground', surface: 'cSurface', elevated: 'cElevated', text: 'cText', muted: 'cMuted', accent: 'cAccent', accent2: 'cAccent2' };
const link = (t: Theme) => `${SITE}/t#${packTheme(t)}`;

function Card({ theme, name, on, onPress, children }: { theme: Theme; name: string; on?: boolean; onPress: () => void; children?: React.ReactNode }) {
  const { c, radius } = useLook();
  const { wide } = useWide();
  return (
    <View style={{ width: wide ? 250 : '100%', gap: 8 }}>
      <Pressable role="radio" aria-checked={on} aria-label={name} onPress={onPress} style={{ borderRadius: Math.max(radius, theme.radius) + 5, borderWidth: 2.5, padding: 3, borderColor: on ? c.accent : 'transparent' }}>
        <ThemePreview theme={theme} />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingLeft: 8 }}>
        <T kind="strong" lines={1} style={{ flex: 1 }}>{name}</T>
        {children}
      </View>
    </View>
  );
}

function ColorEditor({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const app = useApp();
  // Grey has no hue of its own; the last one is kept, so the slider does not jump.
  const [hsl, setHsl] = useState(toHsl(value));
  const [text, setText] = useState(value);
  const [h, s, l] = hsl;
  const set = (next: [number, number, number]) => {
    const hex = fromHsl(...next);
    setHsl(next);
    setText(hex);
    onChange(hex);
  };
  const hues = Array.from({ length: 13 }, (_, i) => fromHsl(i * 30, 90, 55)).join(', ');
  const bar = (label: string, v: number, max: number, track: string, change: (v: number) => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <T kind="small" color="muted" style={{ width: 96 }}>{label}</T>
      <Slider label={label} value={v} max={max} height={14} track={`linear-gradient(90deg, ${track})`} step={max / 100} onChange={change} />
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      {bar(app.t('hue'), h, 359, hues, (v) => set([v, s, l]))}
      {bar(app.t('saturation'), s, 100, `${fromHsl(h, 0, l)}, ${fromHsl(h, 100, l)}`, (v) => set([h, v, l]))}
      {bar(app.t('brightness'), l, 100, `#000000, ${fromHsl(h, s, 50)}, #ffffff`, (v) => set([h, s, v]))}
      <Field label={app.t('hex')} value={text} autoCapitalize="none" autoCorrect={false} maxLength={7} onChangeText={(v) => {
        setText(v);
        const hex = (v.startsWith('#') ? v : `#${v}`).toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(hex)) { setHsl(toHsl(hex)); onChange(hex); }
      }} />
    </View>
  );
}

function Editor({ start, onSave, onClose }: { start: Theme; onSave: (t: Theme) => void; onClose: () => void }) {
  const app = useApp();
  const { c } = useLook();
  const { wide } = useWide();
  const [theme, setTheme] = useState(start);
  const [color, setColor] = useState<ColorName>('accent');
  const bad = problems(theme);
  const valid = parseTheme(theme);
  return (
    <Page title={app.t(start.name ? 'saveTheme' : 'newTheme')}>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 28 }}>
        <View style={{ flex: wide ? 1 : undefined, gap: 18 }}>
          <Field label={app.t('themeName')} value={theme.name} onChangeText={(name) => setTheme({ ...theme, name })} maxLength={MAX_NAME} />
          <Chips options={(['light', 'dark', 'amoled'] as const).map((id) => ({ id, label: app.t(id) }))} value={theme.base} onChange={(base: Base) => setTheme({ ...BUILTIN[base], name: theme.name })} />
          <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {COLOR_NAMES.map((key) => (
              <Pressable key={key} role="radio" aria-checked={key === color} aria-label={app.t(NAMES[key])} onPress={() => setColor(key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42, paddingLeft: 8, paddingRight: 14, borderRadius: 21, borderWidth: 2, borderColor: key === color ? c.accent : c.line }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: theme.colors[key], borderWidth: 1, borderColor: c.line }} />
                <T kind="label">{app.t(NAMES[key])}</T>
              </Pressable>
            ))}
          </View>
          <ColorEditor key={`${color}${theme.base}`} value={theme.colors[color]} onChange={(hex) => setTheme({ ...theme, colors: { ...theme.colors, [color]: hex } })} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T kind="small" color="muted" style={{ width: 96 }}>{app.t('corners')}</T>
            <Slider label={app.t('corners')} value={theme.radius} max={MAX_RADIUS} step={1} onChange={(v) => setTheme({ ...theme, radius: Math.round(v) })} />
          </View>
        </View>
        <View style={{ width: wide ? 330 : '100%', gap: 14 }}>
          <ThemePreview theme={{ ...theme, name: theme.name || 'x' }} />
          {bad.length ? (
            <View role="alert" style={{ gap: 8 }}>
              <T kind="small" color="danger">{app.t('hardToRead', { what: [...new Set(bad.map((p) => app.t(NAMES[p.color]).toLowerCase()))].join(', ') })}</T>
              <Button label={app.t('fixIt')} onPress={() => setTheme(repaired(theme))} />
            </View>
          ) : null}
          <Button kind="main" label={app.t('save')} disabled={!valid} onPress={() => valid && onSave(valid)} />
          <Button kind="quiet" label={app.t('cancel')} onPress={onClose} />
        </View>
      </View>
    </Page>
  );
}

interface GalleryItem { id: string; theme: Theme & { author: string }; mine: boolean }

export default function Themes() {
  const app = useApp();
  const choice = app.setting<ThemeChoice>('look', defaultChoice);
  const mine = app.entries('theme').flatMap((e) => { const t = parseTheme(e.value); return t ? [{ id: e.key, theme: t }] : []; });
  const [edit, setEdit] = useState<{ id: string; theme: Theme } | null>(null);
  const [share, setShare] = useState<Theme | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[] | null>(null);
  const choose = (next: Partial<ThemeChoice>) => app.set('look', { ...choice, ...next });
  const put = (id: string, theme: Theme) => {
    app.change({ op: 'entry.put', kind: 'theme', key: id, value: theme });
    choose({ mode: 'fixed', id });
  };
  const open = () => void app.act(async () => setGallery(await app.api.call<GalleryItem[]>('GET', '/v1/themes')));
  if (edit) return <Editor start={edit.theme} onClose={() => setEdit(null)} onSave={(t) => { put(edit.id, t); setEdit(null); }} />;
  const plain = ({ author: _, ...t }: GalleryItem['theme']) => parseTheme(t);
  return (
    <Page title={app.t('themes')} back>
      <Chips options={[{ id: 'system', label: app.t('system') }, { id: 'light', label: app.t('light') }, { id: 'dark', label: app.t('dark') }, { id: 'amoled', label: app.t('amoled') }]} value={choice.mode === 'system' ? 'system' : choice.id}
        onChange={(id) => (id === 'system' ? choose({ mode: 'system' }) : choose({ mode: 'fixed', id }))} />
      {choice.mode === 'system' ? (
        <View style={{ gap: 8 }}>
          <T kind="label" color="muted">{app.t('darkChoice')}</T>
          <Chips options={[{ id: 'dark', label: app.t('dark') }, { id: 'amoled', label: app.t('amoled') }]} value={choice.night} onChange={(night: Base) => choose({ night })} />
        </View>
      ) : null}
      <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
        {(['light', 'dark', 'amoled'] as const).map((id) => <Card key={id} theme={BUILTIN[id]} name={app.t(id)} on={choice.mode === 'fixed' && choice.id === id} onPress={() => choose({ mode: 'fixed', id })} />)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button kind="main" icon="brush" label={app.t('newTheme')} onPress={() => setEdit({ id: newId(app.me!.region), theme: { ...BUILTIN[choice.mode === 'fixed' && choice.id in BUILTIN ? (choice.id as Base) : 'dark'], name: '' } })} />
        <Button icon="star" label={app.t('gallery')} onPress={open} />
      </View>
      {mine.length ? <T kind="heading">{app.t('myThemes')}</T> : null}
      <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
        {mine.map(({ id, theme }) => (
          <Card key={id} theme={theme} name={theme.name} on={choice.mode === 'fixed' && choice.id === id} onPress={() => choose({ mode: 'fixed', id })}>
            <IconButton name="share" size={19} label={app.t('shareTheme')} onPress={() => setShare(theme)} />
            <IconButton name="edit" size={19} label={app.t('rename')} onPress={() => setEdit({ id, theme })} />
            <IconButton name="trash" size={19} label={app.t('delete')} onPress={() => { app.change({ op: 'entry.delete', kind: 'theme', key: id }); if (choice.id === id) choose({ mode: 'system', id: 'dark' }); }} />
          </Card>
        ))}
      </View>
      <Sheet open={!!share} title={share?.name} onClose={() => setShare(null)}>
        {share ? (
          <>
            <QR text={link(share)} label={app.t('shareTheme')} />
            <Button kind="main" icon="link" label={app.t('copy')} onPress={() => void copyText(link(share)).then(() => app.say(app.t('copied')))} />
            <Button icon="star" label={`${app.t('publish')} · ${app.t('gallery')}`} onPress={() => void app.act(async () => { await app.api.call('POST', '/v1/themes', share); app.say(app.t('published')); setShare(null); })} />
          </>
        ) : null}
      </Sheet>
      <Sheet open={gallery !== null} title={app.t('gallery')} onClose={() => setGallery(null)}>
        {gallery?.length === 0 ? <Empty icon="brush" title={app.t('emptyList')} /> : null}
        {gallery?.map((g) => {
          const theme = plain(g.theme);
          return theme ? (
            <View key={g.id} style={{ gap: 8 }}>
              <ThemePreview theme={theme} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}><T kind="strong" lines={1}>{theme.name}</T><T kind="small" color="muted" lines={1}>{app.t('by', { name: g.theme.author })}</T></View>
                {g.mine ? <IconButton name="trash" label={app.t('delete')} onPress={() => void app.act(async () => { await app.api.call('DELETE', `/v1/themes/${g.id}`); open(); })} /> : null}
                <Button kind="main" label={app.t('apply')} onPress={() => { put(newId(app.me!.region), theme); setGallery(null); }} />
              </View>
            </View>
          ) : null;
        })}
      </Sheet>
    </Page>
  );
}
