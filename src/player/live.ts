import type { Track } from '@/data/types';
import { type Circle, type CircleRules, type Command, type Device, type GuestTitle, type Playback, emptyPlayback } from '@/player/types';

interface StateMessage { type: 'state'; now: string; state: Omit<Playback, 'queue'> & { queue?: Playback['queue'] }; devices: Device[]; circle: Circle | null; titles?: Record<string, GuestTitle> }
type Message =
  | StateMessage
  | { type: 'rev'; rev: number } | { type: 'pass'; pass: string } | { type: 'waiting' } | { type: 'ended'; error?: string }
  | { type: 'refused'; error: string } | { type: 'pong'; t: number; now: number }
  | { type: 'done' | 'error'; id: string; error?: string; found?: Pick<Track, 'ref' | 'title' | 'artist' | 'duration_ms'>[] };

export type Hello = { access: string } | { circle: string; ticket: string; pass?: string };
export type CircleCommand = Partial<CircleRules> & { op: 'start' | 'update' | 'accept' | 'remove' | 'end' | 'forget'; member?: string };

const PAUSES = [500, 1000, 2000, 5000, 10_000, 20_000];

/** One connection to the server, for a device of the account or for a guest of a Circle. It comes back by itself. */
export class Live {
  playback: Playback = emptyPlayback();
  devices: Device[] = [];
  circle: Circle | null = null;
  titles: Record<string, GuestTitle> = {};
  online = false;
  waiting = false; // a guest whom the host has not let in yet
  /** Server time minus the time of this device, in milliseconds. */
  offset = 0;

  onState: () => void = () => {};
  onOnline: (online: boolean) => void = () => {};
  onRev: (rev: number) => void = () => {};
  onPass: (pass: string) => void = () => {};
  onOver: (reason: string) => void = () => {};
  /** This server no longer has the account. */
  onLost: () => void = () => {};

  private ws: WebSocket | null = null;
  private asked = new Map<string, { resolve: (m: { found?: unknown[] }) => void; reject: (e: Error) => void }>();
  private counter = 0;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private bestTrip = Infinity;
  private closed = true;

  constructor(private url: () => string, private hello: () => Promise<Hello>) {}

  open(): void {
    this.closed = false;
    if (!this.ws) void this.connect();
  }

  /** Connects now instead of waiting, when the app comes to the front or the network is back. */
  hurry(): void {
    if (this.closed || this.ws) return;
    if (this.timer) clearTimeout(this.timer);
    this.tries = 0;
    void this.connect();
  }

  close(leave = false): void {
    if (leave) this.post({ leave: true });
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.down();
  }

  command(cmd: Command): Promise<{ found?: unknown[] }> {
    return this.ask({ cmd });
  }
  host(circle: CircleCommand): Promise<{ found?: unknown[] }> {
    return this.ask({ circle });
  }
  async search(text: string): Promise<Pick<Track, 'ref' | 'title' | 'artist' | 'duration_ms'>[]> {
    return ((await this.ask({ search: text })).found ?? []) as Pick<Track, 'ref' | 'title' | 'artist' | 'duration_ms'>[];
  }

  private ask(body: object): Promise<{ found?: unknown[] }> {
    const id = String(++this.counter);
    return new Promise((resolve, reject) => {
      if (!this.online || !this.post({ ...body, id })) {
        reject(new Error('offline'));
        return;
      }
      this.asked.set(id, { resolve, reject });
    });
  }

  private post(body: object): boolean {
    if (this.ws?.readyState !== 1) return false;
    this.ws.send(JSON.stringify(body));
    return true;
  }

  private async connect(): Promise<void> {
    let hello: Hello;
    try {
      hello = await this.hello();
    } catch {
      this.retry();
      return;
    }
    if (this.closed || this.ws) return;
    const ws = new WebSocket(this.url());
    this.ws = ws;
    const timeout = setTimeout(() => ws.close(), 15_000);
    ws.onopen = () => {
      ws.send(JSON.stringify(hello));
      this.bestTrip = Infinity;
      const ping = () => this.post({ ping: Date.now() });
      ping();
      this.clock = setInterval(ping, 20_000);
    };
    ws.onmessage = (e) => {
      clearTimeout(timeout);
      if (this.ws === ws) this.take(JSON.parse(String(e.data)) as Message);
    };
    ws.onclose = () => {
      clearTimeout(timeout);
      if (this.ws !== ws) return;
      this.down();
      this.retry();
    };
    ws.onerror = () => ws.close();
  }

  private down(): void {
    this.ws = null;
    if (this.clock) clearInterval(this.clock);
    const waiting = [...this.asked.values()];
    this.asked.clear();
    waiting.forEach((w) => w.reject(new Error('offline')));
    if (this.online) {
      this.online = false;
      this.onOnline(false);
    }
  }

  private retry(): void {
    if (this.closed) return;
    const pause = PAUSES[Math.min(this.tries++, PAUSES.length - 1)]!;
    this.timer = setTimeout(() => void this.connect(), pause * (0.75 + Math.random() / 2));
  }

  private take(m: Message): void {
    switch (m.type) {
      case 'state': {
        const queue = m.state.queue ?? this.playback.queue;
        this.playback = { ...m.state, queue };
        this.devices = m.devices ?? [];
        this.circle = m.circle;
        if (m.titles) this.titles = m.titles;
        this.waiting = false;
        const came = !this.online;
        this.online = true;
        this.tries = 0;
        if (came) this.onOnline(true);
        this.onState();
        break;
      }
      case 'waiting':
        this.waiting = true;
        this.onState();
        break;
      case 'rev':
        this.onRev(m.rev);
        break;
      case 'pass':
        this.onPass(m.pass);
        break;
      case 'pong': {
        // The quickest answer tells the clock difference best.
        const trip = Date.now() - m.t;
        if (trip < this.bestTrip) {
          this.bestTrip = trip;
          this.offset = m.now - (m.t + trip / 2);
        }
        break;
      }
      case 'ended':
      case 'refused':
        if (m.type === 'refused' && ['unauthorized', 'moving', 'moved'].includes(m.error)) {
          this.ws?.close(); // the next try brings a new key, or goes to the region the account has moved to
          if (m.error === 'moved') this.onLost();
          break;
        }
        this.close();
        this.onOver(m.error ?? 'ended');
        break;
      case 'done':
      case 'error': {
        const asked = this.asked.get(m.id);
        this.asked.delete(m.id);
        if (m.type === 'done') asked?.resolve(m);
        else asked?.reject(new Error(m.error));
        break;
      }
    }
  }
}
