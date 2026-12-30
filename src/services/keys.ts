import * as SecureStore from 'expo-secure-store';

import type { Keys } from '@/data/api';
import type { Session } from '@/data/types';

const NAME = 'session';

/** Sign-in keys live in the system's protected storage. */
export const keys: Keys = {
  async load() {
    const text = await SecureStore.getItemAsync(NAME);
    return text ? (JSON.parse(text) as Session) : null;
  },
  async save(session) {
    if (session) await SecureStore.setItemAsync(NAME, JSON.stringify(session), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    else await SecureStore.deleteItemAsync(NAME);
  },
};
