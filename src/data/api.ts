import type { Session } from '@/data/types';

export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number, readonly details: Record<string, unknown> = {}) {
    super(code);
  }
}
export const OFFLINE = 'offline';

export interface Keys { load(): Promise<Session | null>; save(session: Session | null): Promise<void> }

/** Talks to the server of the person's region. Keys are renewed by one request at a time. */
export class Api {
  session: Session | null = null;
  onSignedOut: () => void = () => {};
  private renewing: Promise<string> | null = null;

  constructor(public base: string, private keys: Keys, private http: typeof fetch = (...a) => fetch(...a)) {}

  async restore(): Promise<Session | null> {
    this.session = await this.keys.load();
    return this.session;
  }

  async enter(session: Session): Promise<void> {
    this.session = session;
    await this.keys.save(session);
  }

  async leave(): Promise<void> {
    this.session = null;
    await this.keys.save(null);
  }

  /** An access key that will live for at least a minute more. */
  async access(): Promise<string> {
    if (!this.session) throw new ApiError('unauthorized', 401);
    if (Date.parse(this.session.access_expires_at) - Date.now() > 60_000) return this.session.access;
    return this.renew();
  }

  private renew(): Promise<string> {
    this.renewing ??= (async () => {
      try {
        const next = await this.raw<Session>('POST', '/v1/auth/refresh', { refresh: this.session!.refresh });
        await this.enter(next);
        return next.access;
      } catch (e) {
        // Only the server's own refusal ends the session; a lost connection does not.
        if (e instanceof ApiError && (e.status === 401 || e.code === 'blocked')) {
          await this.leave();
          this.onSignedOut();
        }
        throw e;
      } finally {
        this.renewing = null;
      }
    })();
    return this.renewing;
  }

  async call<T = void>(method: string, path: string, body?: unknown): Promise<T> {
    const key = await this.access();
    try {
      return await this.raw<T>(method, path, body, key);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401 || !this.session) throw e;
      return this.raw<T>(method, path, body, this.session.access === key ? await this.renew() : this.session.access);
    }
  }

  async raw<T = void>(method: string, path: string, body?: unknown, key?: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (key) headers.Authorization = `Bearer ${key}`;
    const binary = body instanceof Uint8Array || (typeof Blob !== 'undefined' && body instanceof Blob);
    if (body !== undefined && !binary) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await this.http(this.base + path, { method, headers, body: body === undefined ? undefined : binary ? (body as BodyInit) : JSON.stringify(body) });
    } catch {
      throw new ApiError(OFFLINE, 0);
    }
    const text = await res.text().catch(() => '');
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      throw new ApiError(res.ok ? 'bad_answer' : 'unavailable', res.status);
    }
    if (!res.ok) {
      const e = (data ?? {}) as { error?: string; details?: Record<string, unknown> };
      throw new ApiError(e.error ?? 'unavailable', res.status, e.details);
    }
    return data as T;
  }
}
