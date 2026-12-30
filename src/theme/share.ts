import { BASES, COLOR_NAMES, type ColorName, type Theme, parseTheme } from '@/theme/schema';

// The whole theme is inside the link, after "#": it works in every region, and the site never receives it.
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VERSION = 1;

function encode64(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const size = Math.min(3, bytes.length - i) + 1;
    for (let j = 0; j < size; j++) out += DIGITS[(n >> (18 - 6 * j)) & 63];
  }
  return out;
}

function decode64(text: string): number[] | null {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of text) {
    const digit = DIGITS.indexOf(char);
    if (digit < 0) return null;
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
      value &= (1 << bits) - 1;
    }
  }
  return out;
}

export function packTheme(theme: Theme): string {
  const bytes = [VERSION, BASES.indexOf(theme.base), theme.radius];
  for (const key of COLOR_NAMES) for (let i = 1; i < 7; i += 2) bytes.push(parseInt(theme.colors[key].slice(i, i + 2), 16));
  // Written through percent codes: every engine has them, unlike a strict TextDecoder.
  const name = encodeURIComponent(theme.name).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  for (let i = 0; i < name.length; i++) bytes.push(name.charCodeAt(i));
  return encode64(bytes);
}

export function unpackTheme(code: string): Theme | null {
  if (code.length > 400) return null;
  const bytes = decode64(code);
  const head = 3 + COLOR_NAMES.length * 3;
  if (!bytes || bytes.length <= head || bytes[0] !== VERSION) return null;
  const colors = {} as Record<ColorName, string>;
  COLOR_NAMES.forEach((key, i) => {
    colors[key] = '#' + bytes.slice(3 + i * 3, 6 + i * 3).map((b) => b.toString(16).padStart(2, '0')).join('');
  });
  let name: string;
  try {
    name = decodeURIComponent(bytes.slice(head).map((b) => '%' + b.toString(16).padStart(2, '0')).join(''));
  } catch {
    return null;
  }
  return parseTheme({ v: 1, name, base: BASES[bytes[1]!], radius: bytes[2], colors });
}
