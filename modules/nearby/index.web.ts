/** Computers join by a code or a link. */
export const nearby = {
  available: false,
  allow: async () => false,
  advertise: (_code: string | null) => {},
  scan: (_on: boolean) => {},
  onFound: (_listener: (code: string) => void) => () => {},
};
