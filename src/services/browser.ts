import { sha256 } from '@noble/hashes/sha2.js';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { type Api, ApiError } from '@/data/api';
import { inTauri, invoke, listen } from '@/lib/desktop';
import { openPage } from '@/lib/open';
import { getRandomValues } from '@/lib/random';

export type Provider = 'google' | 'apple';
export interface WebTicket { ticket: string; secret: string }

/** A plain browser under development has no address the server may return to. */
export const canUseBrowser = inTauri || Platform.OS !== 'web';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    for (let k = 0; k < Math.min(4, bytes.length - i + 1); k++) out += LETTERS[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

const WAIT = 10 * 60_000;

/**
 * Signs in on the provider's page in the system's browser. The server sends a ticket back to this very device,
 * and the ticket works only together with the secret that never left the app. Null when the person gave up:
 * on a computer nothing tells that the page was closed, so the screen gets a way to stop waiting.
 */
export async function signInWithBrowser(api: Api, provider: Provider, stoppable: (giveUp: () => void) => void): Promise<WebTicket | null> {
  const bytes = new Uint8Array(32);
  getRandomValues(bytes);
  const secret = base64url(bytes);
  const challenge = base64url(sha256(new TextEncoder().encode(secret)));
  const page = async (return_to: string) => (await api.raw<{ url: string }>('POST', '/v1/auth/web', { provider, challenge, return_to })).url;

  if (!inTauri) {
    const back = 'we1ssmusic://auth';
    const r = await WebBrowser.openAuthSessionAsync(await page(back), back);
    if (r.type !== 'success') return null;
    const query = new Map(r.url.split('?')[1]?.split('#')[0]?.split('&').map((p) => p.split('=') as [string, string]));
    return finish(query.get('ticket'), query.get('error') === 'cancelled', secret);
  }

  const port = await invoke<number>('auth_listen');
  let stop = () => {};
  let gaveUp = false;
  const answer = new Promise<string | null | undefined>((resolve) => {
    setTimeout(() => resolve(undefined), WAIT);
    stoppable(() => {
      gaveUp = true;
      resolve(null);
    });
    void listen<{ ticket: string | null }>('auth', (a) => resolve(a.ticket)).then((off) => (stop = off));
  });
  try {
    await openPage(await page(`http://127.0.0.1:${port}/auth`));
    const ticket = await answer;
    return finish(ticket, gaveUp, secret);
  } finally {
    stop();
  }
}

function finish(ticket: string | null | undefined, cancelled: boolean, secret: string): WebTicket | null {
  if (cancelled) return null;
  if (!ticket) throw new ApiError('token_invalid', 401);
  return { ticket, secret };
}
