import Svg, { Circle, Path } from 'react-native-svg';

// One family: 24 units, round ends, a stroke of two.
const LINES = {
  home: 'M4 11.5 12 4l8 7.5M6.5 10v9h11v-9', search: 'M20 20l-4.2-4.2M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6', library: 'M5 4.5v15M9.5 4.5v15M14 5l5 14.2',
  heart: 'M12 19.6S4.2 15 4.2 9.4A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.8 2.4C19.8 15 12 19.6 12 19.6Z', nope: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16M6.5 6.5l11 11', queue: 'M4 7h16M4 12h16M4 17h9M17 15v5M14.5 17.5h5', shuffle: 'M4 7h3.5c5 0 4.5 10 9.5 10H20M4 17h3.5c2 0 3-1.600 3.800-3.400M13.500 9.700C14.300 8.100 15.200 7 17 7h3M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500',
  repeat: 'M5 11V9.500A2.500 2.500 0 0 1 7.500 7H19M16.500 4.500 19 7l-2.500 2.500M19 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M7.500 14.500 5 17l2.500 2.500', devices: 'M4 6h11v8H4zM2.500 17.500H13M17 9h4v10h-4z', people: 'M9 11.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400M3.500 19c0-3 2.400-4.800 5.500-4.800s5.500 1.800 5.500 4.800M16 11.200a2.700 2.700 0 0 0 0-5.300M17.200 14.500c2 .5 3.300 2 3.300 4.300',
  plus: 'M12 5v14M5 12h14', more: 'M5.500 12h.01M12 12h.01M18.500 12h.01', close: 'M6 6l12 12M18 6 6 18', check: 'M5 12.500 10 17.500 19 7', back: 'M15 5l-7 7 7 7', down: 'M5 9l7 7 7-7', right: 'M9 5l7 7-7 7', download: 'M12 4v11M7.500 11 12 15.500 16.500 11M5 19.500h14', upload: 'M12 16V5M7.500 9 12 4.500 16.500 9M5 19.500h14',
  volume: 'M4 10v4h3.500L12 18V6l-4.500 4zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.700 7.700 0 0 1 0 11', gear: 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400M12 3.500v2.300M12 18.200v2.300M3.500 12h2.300M18.200 12h2.300M6 6l1.600 1.600M16.400 16.400 18 18M18 6l-1.600 1.600M7.600 16.400 6 18', edit: 'M5 19l.8-3.800L16 5l3 3L8.800 18.200zM14 7l3 3', trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7',
  share: 'M12 14V4M8 7.500 12 3.500l4 4M6 11H5v9h14v-9h-1', link: 'M10 14l4-4M8.500 11.500 6 14a3.500 3.500 0 0 0 5 5l2.500-2.500M15.500 12.500 18 10a3.500 3.500 0 0 0-5-5l-2.500 2.500', brush: 'M14 4.500 19.500 10 11 15.500 8.500 13zM8.500 13C6 13 5 15 5 19.500c4 0 6.200-1.200 6-4', file: 'M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0V6l10-2v12M19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0', scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8',
  wave: 'M3 12c2.300-6 4.600-6 6.900 0s4.600 6 6.900 0c1.200-3 2.800-3.600 4.200-1.800', sliders: 'M5 7h8M17 7h2M5 12h2M11 12h8M5 17h9M18 17h1M15 5v4M9 10v4M16 15v4', flag: 'M6 20V4.500h11l-2 4 2 4H6', star: 'M12 4l2.400 5 5.600.7-4.100 3.800 1.100 5.500-5-2.700-5 2.700 1.100-5.500L4 9.700 9.600 9z',
} as const;
const SOLID = {
  play: 'M7.500 4.800v14.400a.8.8 0 0 0 1.200.7l11.300-7.200a.8.8 0 0 0 0-1.400L8.700 4.100a.8.800 0 0 0-1.200.7Z', pause: 'M7.200 4.500h2.600a.9.9 0 0 1 .9.9v13.200a.9.9 0 0 1-.9.9H7.200a.9.900 0 0 1-.9-.9V5.400a.9.900 0 0 1 .9-.9ZM14.200 4.500h2.600a.9.900 0 0 1 .9.9v13.200a.9.900 0 0 1-.9.900h-2.600a.9.900 0 0 1-.9-.9V5.400a.9.900 0 0 1 .9-.9Z',
  next: 'M5.500 5.500v13a.7.7 0 0 0 1.100.6l9.400-6.500v5.900a.9.900 0 0 0 .9.900h.7a.9.900 0 0 0 .9-.9v-13a.9.900 0 0 0-.9-.9h-.7a.9.900 0 0 0-.9.900v5.900L6.600 4.900a.7.700 0 0 0-1.100.6Z', previous: 'M18.500 5.500v13a.7.700 0 0 1-1.100.6L8 12.600v5.900a.9.900 0 0 1-.9.900h-.7a.9.900 0 0 1-.9-.9v-13a.9.900 0 0 1 .9-.9h.7a.9.900 0 0 1 .9.900v5.900l9.400-6.500a.7.700 0 0 1 1.100.6Z', liked: LINES.heart,
} as const;
export type IconName = keyof typeof LINES | keyof typeof SOLID;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const solid = name in SOLID;
  const d = solid ? SOLID[name as keyof typeof SOLID] : LINES[name as keyof typeof LINES];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'more' ? (
        [5.5, 12, 18.5].map((x) => <Circle key={x} cx={x} cy={12} r={1.7} fill={color} />)
      ) : (
        <Path d={d} fill={solid ? color : 'none'} stroke={solid ? undefined : color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </Svg>
  );
}

/** The mark: a wave that is also the letter W. */
export function Mark({ size = 28, color, second }: { size?: number; color: string; second: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <Path d="M3 11c2.500 0 3.200 12 6.500 12S13.500 9 16 9s3.200 14 6.500 14S26.500 11 29 11" stroke={color} strokeWidth={3.6} strokeLinecap="round" />
      <Circle cx={16} cy={9} r={2.6} fill={second} />
    </Svg>
  );
}
