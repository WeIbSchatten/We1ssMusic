import type { Push } from '@/services/push.types';

/** Computers stay connected while the program is open. */
export const push: Push = { kind: null, address: async () => null, onTap: () => {} };
