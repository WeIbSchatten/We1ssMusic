import makeQr from 'qrcode-generator';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Always dark on white: cameras read it in any theme. */
export function QR({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const qr = makeQr(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return (
    <View role="img" aria-label={label} style={{ padding: 14, borderRadius: 16, backgroundColor: '#ffffff', alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`}><Path d={d} fill="#05080f" /></Svg>
    </View>
  );
}
