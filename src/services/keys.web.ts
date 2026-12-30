import type { Keys } from '@/data/api';
import type { Session } from '@/data/types';
import { inTauri, invoke } from '@/lib/desktop';

const NAME = 'session';

/** Computers keep the keys in the system's credential store, a browser under development in its own. */
export const keys: Keys = {
  async load() {
    const text = inTauri ? await invoke<string | null>('secret_load') : localStorage.getItem(NAME);
    return text ? (JSON.parse(text) as Session) : null;
  },
  async save(session) {
    const text = session && JSON.stringify(session);
    if (inTauri) await invoke('secret_save', { text });
    else if (text) localStorage.setItem(NAME, text);
    else localStorage.removeItem(NAME);
  },
};
