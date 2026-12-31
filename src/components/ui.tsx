import { type ReactNode, useRef, useState } from 'react';
import { ActivityIndicator, type GestureResponderEvent, Modal, Platform, Pressable, ScrollView, type StyleProp, Text, TextInput, type TextInputProps, type TextStyle, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons';
import { useLook, useWide } from '@/components/look';
import { useApp } from '@/services/hooks';

const FONT = { 400: 'Onest_400Regular', 500: 'Onest_500Medium', 700: 'Onest_700Bold', 800: 'Onest_800ExtraBold' } as const;
type Kind = 'hero' | 'title' | 'heading' | 'body' | 'strong' | 'small' | 'label';
const TYPE: Record<Kind, TextStyle> = {
  hero: { fontFamily: FONT[800], fontSize: 34, lineHeight: 40, letterSpacing: -0.8 }, title: { fontFamily: FONT[800], fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  heading: { fontFamily: FONT[700], fontSize: 18, lineHeight: 24, letterSpacing: -0.2 }, body: { fontFamily: FONT[400], fontSize: 15, lineHeight: 21 }, strong: { fontFamily: FONT[500], fontSize: 15, lineHeight: 20 },
  small: { fontFamily: FONT[400], fontSize: 13, lineHeight: 18 }, label: { fontFamily: FONT[500], fontSize: 13, lineHeight: 18 },
};

export function T({ kind = 'body', color = 'text', lines, style, children, heading }: { kind?: Kind; color?: 'text' | 'muted' | 'accentText' | 'danger' | 'good' | 'onAccent'; lines?: number; style?: StyleProp<TextStyle>; children: ReactNode; heading?: boolean }) {
  const { c } = useLook();
  return (
    <Text role={heading || kind === 'title' || kind === 'hero' || kind === 'heading' ? 'heading' : undefined} numberOfLines={lines} style={[TYPE[kind], { color: c[color] }, style]}>
      {children}
    </Text>
  );
}

export function Button({ label, icon, onPress, kind = 'plain', busy, disabled, style }: { label: string; icon?: IconName; onPress: () => void; kind?: 'main' | 'plain' | 'quiet' | 'danger'; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useLook();
  const color = kind === 'main' ? c.onAccent : kind === 'danger' ? c.danger : kind === 'quiet' ? c.accentText : c.text;
  return (
    <Pressable
      role="button" aria-label={label} aria-disabled={disabled || busy} disabled={disabled || busy} onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        { minHeight: 44, paddingHorizontal: kind === 'quiet' ? 8 : 20, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        { backgroundColor: kind === 'main' ? c.accent : kind === 'quiet' ? (hovered ? c.hover : 'transparent') : hovered ? c.elevated : c.hover }, style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : icon ? <Icon name={icon} size={19} color={color} /> : null}
      <Text numberOfLines={1} style={[TYPE.strong, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ name, label, onPress, size = 22, on, tint, filled, disabled }: { name: IconName; label: string; onPress: (e: GestureResponderEvent) => void; size?: number; on?: boolean; tint?: string; filled?: boolean; disabled?: boolean }) {
  const { c } = useLook();
  const color = tint ?? (filled ? c.onAccent2 : on ? c.accentText : c.muted);
  const box = Math.max(filled ? size + 22 : 40, 40);
  return (
    <Pressable
      role="button" aria-label={label} aria-pressed={on} aria-disabled={disabled} disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ width: box, height: box, borderRadius: box / 2, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.7 : 1, backgroundColor: filled ? c.accent2 : hovered ? c.hover : 'transparent' })}
    >
      <Icon name={name} size={size} color={color} />
    </Pressable>
  );
}

export function Field({ label, hint, error, style, ...rest }: TextInputProps & { label: string; hint?: string; error?: string }) {
  const { c, radius } = useLook();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T kind="label" color="muted">{label}</T>
      <TextInput
        aria-label={label} placeholderTextColor={c.muted} selectionColor={c.accent} {...rest}
        onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
        style={[TYPE.body, { color: c.text, backgroundColor: c.surface, borderWidth: 1.5, borderColor: error ? c.danger : focus ? c.accent : c.line, borderRadius: Math.min(radius, 16), paddingHorizontal: 14, minHeight: 48, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null) } as unknown as TextStyle, rest.multiline && { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' }, style]}
      />
      {error || hint ? <T kind="small" color={error ? 'danger' : 'muted'}>{error ?? hint}</T> : null}
    </View>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (on: boolean) => void }) {
  const { c } = useLook();
  return (
    <Pressable role="switch" aria-checked={value} aria-label={label} onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <T kind="strong">{label}</T>
        {hint ? <T kind="small" color="muted">{hint}</T> : null}
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: value ? c.accent : c.elevated, borderWidth: 1, borderColor: value ? c.accent : c.line, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: value ? c.onAccent : c.muted }} />
      </View>
    </Pressable>
  );
}

export function Chips<V extends string>({ options, value, onChange, many }: { options: { id: V; label: string }[]; value: V | V[]; onChange: (v: V) => void; many?: boolean }) {
  const { c } = useLook();
  return (
    <View role={many ? 'group' : 'radiogroup'} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = Array.isArray(value) ? value.includes(o.id) : value === o.id;
        return (
          <Pressable key={o.id} role={many ? 'checkbox' : 'radio'} aria-checked={on} aria-label={o.label} onPress={() => onChange(o.id)}
            style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', backgroundColor: on ? c.accent : c.hover }}>
            <Text style={[TYPE.label, { color: on ? c.onAccent : c.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A bar for the position, the volume and the colours. Works by touch, mouse and keyboard. */
export function Slider({ label, value, max, onChange, live = true, height = 5, track, step }: { label: string; value: number; max: number; onChange: (v: number) => void; live?: boolean; height?: number; track?: string; step?: number }) {
  const { c } = useLook();
  const width = useRef(1);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState(false);
  const shown = drag ?? value;
  const share = max > 0 ? Math.max(0, Math.min(1, shown / max)) : 0;
  const at = (e: GestureResponderEvent) => Math.max(0, Math.min(max, (e.nativeEvent.locationX / width.current) * max));
  const by = step ?? max / 20;
  // Browsers' own events, which the types of phones do not know.
  const web: object = Platform.OS === 'web' ? {
    tabIndex: 0, onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false),
    onKeyDown: (e: { key: string; preventDefault(): void }) => {
      const to = { ArrowRight: value + by, ArrowUp: value + by, ArrowLeft: value - by, ArrowDown: value - by, Home: 0, End: max }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      onChange(Math.max(0, Math.min(max, to)));
    },
  } : {};
  return (
    <View
      role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(shown)}
      onLayout={(e) => { width.current = e.nativeEvent.layout.width || 1; }}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => { setDrag(at(e)); if (live) onChange(at(e)); }} onResponderMove={(e) => { setDrag(at(e)); if (live) onChange(at(e)); }}
      onResponderRelease={(e) => { onChange(at(e)); setDrag(null); }} onResponderTerminate={() => setDrag(null)}
      style={{ height: 28, justifyContent: 'center', flex: 1, cursor: 'pointer' } as ViewStyle} {...web}
    >
      <View pointerEvents="none" style={[{ height, borderRadius: height, backgroundColor: c.line, overflow: 'hidden' }, track ? ({ backgroundImage: track } as ViewStyle) : null]}>
        {track ? null : <View style={{ width: `${share * 100}%`, height, borderRadius: height, backgroundColor: c.accent }} />}
      </View>
      {hover || drag !== null || track || Platform.OS !== 'web' ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: `${share * 100}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: c.accent2, boxShadow: '0 1px 4px rgba(0,0,0,0.35)' }} />
      ) : null}
    </View>
  );
}

/** From the bottom on phones, in the middle on computers. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title?: string; onClose: () => void; children: ReactNode }) {
  const { c, radius } = useLook();
  const { wide } = useWide();
  const app = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable aria-label={app.t('close')} onPress={onClose} style={{ flex: 1, backgroundColor: c.scrim, justifyContent: wide ? 'center' : 'flex-end', alignItems: 'center', padding: wide ? 24 : 0 }}>
        <Pressable role="dialog" aria-label={title} onPress={() => {}} style={{ width: '100%', maxWidth: 480, maxHeight: '88%', backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderTopLeftRadius: radius + 6, borderTopRightRadius: radius + 6, borderBottomLeftRadius: wide ? radius + 6 : 0, borderBottomRightRadius: wide ? radius + 6 : 0, paddingBottom: wide ? 12 : insets.bottom + 8, cursor: 'auto' } as ViewStyle}>
          {title ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 10, paddingTop: 12 }}>
              <T kind="heading" lines={2} style={{ flex: 1 }}>{title}</T>
              <IconButton name="close" label={app.t('close')} onPress={onClose} />
            </View>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: title ? 8 : 20, gap: 14 }}>{children}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function MenuItem({ icon, label, onPress, danger, on }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; on?: boolean }) {
  const { c, radius } = useLook();
  const color = danger ? c.danger : on ? c.accentText : c.text;
  return (
    <Pressable role="menuitem" aria-label={label} onPress={onPress} style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 46, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: Math.min(radius, 12), backgroundColor: pressed || hovered ? c.hover : 'transparent' })}>
      <Icon name={icon} size={21} color={danger ? c.danger : on ? c.accentText : c.muted} />
      <Text numberOfLines={1} style={[TYPE.body, { color, flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text?: string; children?: ReactNode }) {
  const { c } = useLook();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 56, paddingHorizontal: 24, gap: 10 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
        <Icon name={icon} size={32} color={c.accentText} />
      </View>
      <T kind="heading" style={{ textAlign: 'center' }}>{title}</T>
      {text ? <T color="muted" style={{ textAlign: 'center', maxWidth: 380 }}>{text}</T> : null}
      {children ? <View style={{ marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>{children}</View> : null}
    </View>
  );
}

export function Notices() {
  const app = useApp();
  const { c, radius } = useLook();
  const { wide } = useWide();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" role="status" aria-live="polite" style={{ position: 'absolute', left: 0, right: 0, bottom: (wide ? 112 : 150) + insets.bottom, alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
      {app.notices.map((n) => (
        <View key={n.id} style={{ maxWidth: 460, backgroundColor: c.elevated, borderWidth: 1, borderColor: n.bad ? c.danger : c.line, borderRadius: Math.min(radius, 16), paddingHorizontal: 18, paddingVertical: 12, boxShadow: '0 8px 30px rgba(0,0,0,0.3)' }}>
          <T kind="strong">{n.text}</T>
        </View>
      ))}
    </View>
  );
}
