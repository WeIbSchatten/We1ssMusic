import { getRandomValues } from '@/lib/random';

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/** An identifier like the server's: region, time, chance. */
export function newId(region: string, now = Date.now()): string {
  const bytes = new Uint8Array(16);
  getRandomValues(bytes);
  for (let i = 0, t = now; i < 6; i++, t = Math.floor(t / 256)) bytes[5 - i] = t % 256;
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return `${region}_${out}${ALPHABET[(value << (5 - bits)) & 31]}`;
}
