import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useLook } from '@/components/look';
import { hash } from '@/lib/format';
import { useApp } from '@/services/hooks';
import { fromHsl, mix, toHsl } from '@/theme/color';

/** A picture of waves for music without a cover: its own for every album, in the colours of the theme. */
export function Drawn({ seed, size }: { seed: string; size: number }) {
  const { c } = useLook();
  const h = hash(seed);
  const pick = (shift: number, n: number) => (h >>> shift) % n;
  // The accent turned a little to either side: different, but of one family.
  const [hue, sat, light] = toHsl(c.accent);
  const tone = fromHsl((hue + pick(17, 90) - 45 + 360) % 360, sat, light);
  const ground = mix(tone, c.background, 0.35 + pick(0, 45) / 100);
  const wave = mix(tone, c.accent2, pick(5, 60) / 100);
  const lines = [0, 1, 2].map((i) => {
    const y = 34 + i * 18 + pick(3 * i, 8);
    const a = 6 + pick(4 + 3 * i, 14);
    return `M-5 ${y}C15 ${y - a} 30 ${y + a} 50 ${y}S85 ${y - a} 105 ${y}`;
  });
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Rect width={100} height={100} fill={ground} />
      <Circle cx={20 + pick(7, 60)} cy={22 + pick(11, 16)} r={9 + pick(15, 9)} fill={c.accent2} opacity={0.9} />
      {lines.map((d, i) => <Path key={i} d={d} stroke={wave} strokeWidth={5 + i * 2} strokeLinecap="round" fill="none" opacity={0.95 - i * 0.25} />)}
    </Svg>
  );
}

export function Cover({ refs, seed, size, round }: { refs?: string; seed: string; size: number; round?: boolean }) {
  const app = useApp();
  const { radius } = useLook();
  const url = refs ? app.cover(refs) : null;
  const [broken, setBroken] = useState('');
  return (
    <View aria-hidden style={{ width: size, height: size, borderRadius: round ? size / 2 : Math.min(radius, size / 5), overflow: 'hidden' }}>
      <Drawn seed={seed} size={size} />
      {url && url !== broken ? <Image source={{ uri: url }} style={{ position: 'absolute', width: size, height: size }} contentFit="cover" transition={150} onError={() => setBroken(url)} /> : null}
    </View>
  );
}
