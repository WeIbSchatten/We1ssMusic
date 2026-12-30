import { type NativeModule, requireNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

declare class NearbyModule extends NativeModule<{ found: (e: { code: string }) => void }> {
  advertise(code: string | null): void;
  scan(on: boolean): void;
}
const native = requireNativeModule<NearbyModule>('Nearby');

/** Finding a Circle by Bluetooth. The air carries only the Circle's temporary code, never a name or an account. */
export const nearby = {
  available: true,
  /** Android asks here; iOS asks by itself at the first use. */
  async allow(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    const { BLUETOOTH_SCAN, BLUETOOTH_ADVERTISE, BLUETOOTH_CONNECT, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS;
    // Before Android 12 searching by Bluetooth counted as a location.
    const need = Number(Platform.Version) >= 31 ? [BLUETOOTH_SCAN, BLUETOOTH_ADVERTISE, BLUETOOTH_CONNECT] : [ACCESS_FINE_LOCATION];
    const got = await PermissionsAndroid.requestMultiple(need);
    return need.every((p) => got[p] === 'granted');
  },
  advertise: (code: string | null) => native.advertise(code),
  scan: (on: boolean) => native.scan(on),
  onFound: (listener: (code: string) => void) => {
    const sub = native.addListener('found', (e) => listener(e.code));
    return () => sub.remove();
  },
};
