/** The person's volume with loud recordings turned down, so that tracks sound alike. Quiet ones are left as they are. */
export function loudness(volume: number, gainDb: number): number {
  return Math.max(0, Math.min(1, volume * Math.min(1, 10 ** (gainDb / 20))));
}
