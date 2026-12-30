import * as Crypto from 'expo-crypto';

export function getRandomValues(bytes: Uint8Array): void {
  Crypto.getRandomValues(bytes);
}
