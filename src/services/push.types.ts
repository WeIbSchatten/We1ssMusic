export interface Address { kind: 'fcm' | 'apns'; token: string }

/** Lets a sleeping phone be asked to go on with the music. The only notification there is, so any tap means "play here". */
export interface Push {
  kind: Address['kind'] | null;
  /** Null when the person refused, or the phone has no such service. */
  address(ask: boolean, channel: string): Promise<Address | null>;
  onTap(handler: () => void): void;
}
