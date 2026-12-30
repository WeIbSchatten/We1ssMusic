// Positions in a playlist are strings that sort byte by byte, as the server sorts them. A new one always
// fits between two others, so moving a track changes one row and offline moves of two devices add up.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** A string that sorts after `a` and before `b`; '' stands for the beginning and the end. */
export function between(a: string, b: string): string {
  if (b !== '' && a >= b) throw new Error(`no place between ${a} and ${b}`);
  let out = '';
  for (let i = 0; ; i++) {
    const low = i < a.length ? DIGITS.indexOf(a[i]!) : 0;
    const high = b !== '' && i < b.length ? DIGITS.indexOf(b[i]!) : DIGITS.length;
    if (low === high) {
      out += DIGITS[low];
      continue;
    }
    const middle = Math.floor((low + high) / 2);
    if (middle > low) return out + DIGITS[middle];
    // Neighbours: keep the lower digit; from here on only `a` limits the rest.
    out += DIGITS[low];
    b = '';
  }
}

/** Positions for n items in a row after `a` and before `b`. */
export function spread(a: string, b: string, n: number): string[] {
  if (n <= 0) return [];
  const middle = between(a, b);
  const left = Math.floor((n - 1) / 2);
  return [...spread(a, middle, left), middle, ...spread(middle, b, n - 1 - left)];
}
