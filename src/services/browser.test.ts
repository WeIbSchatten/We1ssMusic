import { base64url } from '@/services/browser';

test('base64url is what the server expects', () => {
  for (let n = 0; n < 40; n++) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 73 + n * 31) % 256);
    expect(base64url(bytes)).toBe(Buffer.from(bytes).toString('base64url'));
  }
});
