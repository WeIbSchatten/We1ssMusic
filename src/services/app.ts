import { nearby } from 'nearby';
import { AppState, Platform } from 'react-native';

import { Api, ApiError, isAway } from '@/data/api';
import { openDb } from '@/data/db';
import type { Db } from '@/data/db.types';
import { Library } from '@/data/library';
import { entryKey } from '@/data/state';
import type { Change, Entry, FileTrack, Region, Session, Track, User } from '@/data/types';
import { newId } from '@/lib/ids';
import { type Key, type Lang, errorKey, translate } from '@/lib/i18n';
import { inTauri, invoke, listen } from '@/lib/desktop';
import { openPage } from '@/lib/open';
import { spread } from '@/lib/position';
import { Controller, type Played } from '@/player/controller';
import { makeEngine } from '@/player/engine';
import { Live } from '@/player/live';
import type { Command, Source } from '@/player/types';
import { SERVERS, regionOfCode, socket } from '@/services/config';
import { Downloads } from '@/services/downloads';
import { files } from '@/services/files';
import { keys } from '@/services/keys';
import { push } from '@/services/push';
import { Uploads } from '@/services/upload';

export interface Me extends User { used_bytes: number; moderator: boolean }
export interface DriftSettings { mood: string; activity: string; novelty: number; sources: string[]; like?: string }
export interface Pick extends Track { reason: { code: string; text?: string } }
export interface Server { peer: Region | ''; providers: string[]; web?: string[]; push?: string[] }
/** A new version of the program on a computer. "page": this copy cannot replace itself. */
export interface Update { phase: 'none' | 'loading' | 'ready' | 'page'; version: string; page: string }
export interface Notice { id: number; text: string; bad: boolean }

const FILE_RULES = { offline: true, analyse: true, store: true, attribution: false };
export const defaultDrift: DriftSettings = { mood: '', activity: '', novelty: 0.5, sources: [] };

export function deviceName(): string {
  if (Platform.OS === 'web') {
    const agent = navigator.userAgent;
    return /Windows/.test(agent) ? 'Windows' : /Mac/.test(agent) ? 'Mac' : /Linux/.test(agent) ? 'Linux' : 'Web';
  }
  const c = Platform.constants as { Model?: string; interfaceIdiom?: string };
  return Platform.OS === 'ios' ? (c.interfaceIdiom === 'pad' ? 'iPad' : 'iPhone') : (c.Model ?? 'Android');
}

/** Everything the screens talk to. There is one, and it tells them when to look again. */
class App {
  phase: 'starting' | 'out' | 'in' = 'starting';
  lang: Lang = 'ru';
  me: Me | null = null;
  api = new Api(SERVERS.eu, keys);
  library!: Library;
  live!: Live;
  player!: Controller;
  uploads!: Uploads;
  downloads!: Downloads;
  notices: Notice[] = [];
  drift: (DriftSettings & { on: boolean }) | null = null;
  update: Update | null = null;
  /** What the server of the account can do. */
  server: Server = { peer: '', providers: [] };
  /** Why the wave chose a track, by ref. */
  reasons = new Map<string, Pick['reason']>();

  /** Whether this phone looks for Circles by Bluetooth, and what it has found. */
  nearbyOn = false;
  /** Whether this phone may be asked to play while it sleeps. */
  wakeOn = false;
  private tapped = false;
  near: { code: string; host: string } | null = null;
  private refused = new Set<string>(); // Circles the person has declined
  private air = '';

  /** A Circle of someone else, while this person is a guest in it. */
  guest: { live: Live; player: Controller; code: string } | null = null;

  private db!: Db;
  private engine = makeEngine();
  private names = new Map<string, { track: Track; until: number }>();
  private asking = new Map<string, Promise<void>>();
  private links = new Map<string, { url: string; until: number }>();
  private listeners = new Set<() => void>();
  private version = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private driftBusy = false;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  snapshot = () => this.version;
  tell = () => {
    this.version++;
    this.listeners.forEach((l) => l());
  };

  t = (key: Key, values?: Record<string, string | number>) => translate(this.lang, key, values);

  speak(lang: Lang): void {
    this.lang = lang;
    this.tell();
  }

  say(text: string, bad = false): void {
    const notice = { id: Date.now() + Math.random(), text, bad };
    this.notices = [...this.notices.slice(-2), notice];
    this.tell();
    setTimeout(() => {
      this.notices = this.notices.filter((n) => n !== notice);
      this.tell();
    }, bad ? 6000 : 3000);
  }
  fail = (e: unknown): void => {
    const code = e instanceof ApiError ? e.code : e instanceof Error ? e.message : '';
    this.say(this.t(errorKey(code)), true);
  };
  /** Runs an action of the person and shows what went wrong. */
  act = async <T>(work: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await work();
    } catch (e) {
      this.fail(e);
      return undefined;
    }
  };

  async start(lang: Lang): Promise<void> {
    this.lang = lang;
    this.db = await openDb();
    if (inTauri) void this.followUpdates();
    const session = await this.api.restore().catch(() => null);
    this.api.onSignedOut = () => void this.leave(false);
    this.api.onMoved = this.moved;
    nearby.onFound(this.heard);
    push.onTap(() => {
      this.tapped = true;
      this.continueHere();
    });
    if (session) await this.begin(session);
    else this.phase = 'out';
    this.tell();
  }

  private async followUpdates(): Promise<void> {
    const take = (u: Update) => {
      this.update = u.phase === 'none' ? null : u;
      this.tell();
    };
    await listen<Update>('update', take);
    take(await invoke<Update>('update_status'));
  }
  /** Looks for a new version now; says so when there is none. */
  async checkUpdate(): Promise<void> {
    const found = await invoke<Update>('update_check').catch(() => {
      throw new ApiError('offline', 0);
    });
    if (found.phase === 'none') this.say(this.t('updateNone'));
  }
  async installUpdate(): Promise<void> {
    if (this.update?.phase === 'page') return openPage(this.update.page);
    await invoke('update_install').catch((e: unknown) => {
      console.warn('update', e);
      if (this.update) this.update = { ...this.update, phase: 'page' }; // the button leads to the page now
      throw new ApiError('update_failed', 0);
    });
  }

  async enter(session: Session): Promise<void> {
    this.api.base = SERVERS[session.user.region];
    await this.api.enter(session);
    await this.begin(session);
  }

  /** The account has moved while this device was busy or asleep. The library on it stays as it is. */
  private moved = (region: Region): string => {
    this.links.clear(); // they lead to the old storage
    if (this.me) {
      this.me = { ...this.me, region };
      void this.db.write([{ table: 'meta', id: 'me', value: this.me }]);
    }
    this.say(this.t('moved', { region: this.t(region === 'ru' ? 'regionRu' : 'regionEu') }));
    setTimeout(() => {
      this.live?.hurry();
      void this.refreshMe();
    }, 0);
    return SERVERS[region];
  };

  private async begin(session: Session): Promise<void> {
    const { region } = session.user;
    this.api.base = SERVERS[region];
    this.lang = session.user.lang;
    const saved = new Map(await this.db.load<Me & string>('meta'));
    // Rows of another account must never mix with this one.
    if (saved.has('owner') && saved.get('owner') !== session.user.id) await this.db.clear();
    await this.db.write([{ table: 'meta', id: 'owner', value: session.user.id }]);
    this.me = saved.get('owner') === session.user.id && saved.get('me') ? (saved.get('me') as Me) : { ...session.user, used_bytes: 0, moderator: false };

    this.library = new Library(this.db, (body) => this.api.call('POST', '/v1/sync', body), () => newId(this.me?.region ?? region));
    this.library.onRejected = () => this.say(this.t('eGeneral'), true);
    this.library.subscribe(() => {
      this.tell();
      void this.downloads.run();
    });
    this.downloads = new Downloads(this.api, this.db, files, () => this.library.state, (ref) => this.mayDownload(ref), () => this.setting('downloadQuality', 'high'));
    this.downloads.onChange = this.tell;
    await this.downloads.load();
    await this.library.load();

    this.uploads = new Uploads(this.api);
    this.uploads.onChange = this.tell;
    this.uploads.onDone = () => void this.sync();

    this.live = new Live(() => socket(this.api.base), async () => ({ access: await this.api.access() }));
    this.live.onRev = (rev) => {
      if (rev > this.library.rev) void this.sync();
    };
    this.live.onLost = () => void this.sync(); // the answer tells where to go
    this.live.onState = () => {
      this.tuneAir();
      this.tell();
    };
    this.live.onOnline = (on) => {
      if (on) void this.sync();
      if (on) setTimeout(() => this.continueHere(), 0); // when the state has settled
      this.tell();
    };
    this.player = this.makePlayer(this.live, () => session.device_id);
    this.phase = 'in';
    this.nearbyOn = nearby.available && !!saved.get('nearby');
    this.wakeOn = !!push.kind && !!saved.get('wake');
    // The address changes from time to time.
    if (this.wakeOn) void this.tellAddress(false).catch(() => {});
    this.tuneAir();
    this.live.open();
    void this.sync();
    void this.refreshMe();
    this.timer = setInterval(() => void this.sync(), 60_000);
  }

  private makePlayer(live: Live, me: () => string): Controller {
    const player = new Controller(this.engine, live, {
      get me() {
        return me();
      },
      newId: () => newId('q'),
      source: (qid, ref) => this.source(qid, ref),
      played: (p) => this.remember(p),
      failed: (ref) => this.say(this.t('eTrack', { name: this.track(ref)?.title ?? '…' }), true),
      low: () => void this.moreDrift(),
    });
    player.onChange = this.tell;
    return player;
  }

  /** The one the person sees and presses: the Circle they are in, or their own. */
  get shown(): Controller {
    return this.guest?.player ?? this.player;
  }
  get shownLive(): Live {
    return this.guest?.live ?? this.live;
  }

  press = (c: Command): void => {
    void this.act(async () => {
      const { shown } = this;
      const sleeping = !this.guest && this.live.online && shown.state.device_id && !this.live.devices.some((d) => d.id === shown.state.device_id);
      // The device that sounded is gone: a press here means "play here".
      if (sleeping && ['play', 'set', 'jump', 'next', 'previous'].includes(c.op)) await this.live.command({ op: 'transfer', device_id: this.api.session!.device_id });
      await shown.do(c);
    });
  };

  play(refs: string[], index = 0): void {
    if (refs.length === 0) return;
    if (this.guest) {
      this.press({ op: 'add', refs: [refs[index]!] });
      this.say(this.t('addedToQueue'));
      return;
    }
    this.drift = null;
    const from = Math.max(0, Math.min(index - 500, refs.length - 5000));
    this.press({ op: 'set', refs: refs.slice(from, from + 5000), index: index - from });
  }
  enqueue(refs: string[], next = false): void {
    this.press({ op: next ? 'add_next' : 'add', refs: refs.slice(0, 500) });
    this.say(this.t('addedToQueue'));
  }

  async sync(): Promise<void> {
    if (this.phase !== 'in') return;
    try {
      await this.library.sync();
      await this.sendPlays();
    } catch (e) {
      if (!isAway(e) && !(e instanceof ApiError && e.status === 401)) console.warn('sync', e);
    }
  }

  async refreshMe(): Promise<void> {
    void this.api.raw<Server>('GET', '/v1/region').then((server) => {
      this.server = server;
      this.tell();
    }, () => {});
    const me = await this.api.call<Me>('GET', '/v1/me').catch(() => null);
    if (!me) return;
    this.me = me;
    this.lang = me.lang;
    await this.db.write([{ table: 'meta', id: 'me', value: me }]);
    this.tell();
  }

  /** A tap on "music waits here": takes the music over and goes on with it. */
  private continueHere(): void {
    if (!this.tapped || this.phase !== 'in' || !this.live.online || this.guest) return;
    this.tapped = false;
    void this.act(async () => {
      await this.live.command({ op: 'transfer', device_id: this.api.session!.device_id });
      if (!this.live.playback.playing && this.live.playback.current) await this.player.do({ op: 'play' });
    });
  }
  private async tellAddress(ask: boolean): Promise<boolean> {
    const address = await push.address(ask, this.t('wakeChannel'));
    if (!address) return false;
    await this.api.call('POST', '/v1/push', address);
    return true;
  }
  async setWake(on: boolean): Promise<void> {
    if (on && !(await this.tellAddress(true))) throw new ApiError('no_push', 0);
    if (!on) await this.api.call('POST', '/v1/push', { kind: '', token: '' });
    this.wakeOn = on;
    await this.db.write([{ table: 'meta', id: 'wake', value: on || null }]);
    this.tell();
  }
  /** Whether both this phone and its server know how. */
  get mayWake(): boolean {
    return !!push.kind && !!this.server.push?.includes(push.kind);
  }

  // Bluetooth: the host tells the code of the Circle, everybody else listens while the app is open.
  async setNearby(on: boolean): Promise<void> {
    if (on && !(await nearby.allow())) {
      this.say(this.t('nearbyNo'), true);
      return;
    }
    this.nearbyOn = on;
    this.near = null;
    await this.db.write([{ table: 'meta', id: 'nearby', value: on || null }]);
    this.tuneAir();
    this.tell();
  }
  tuneAir(): void {
    if (!nearby.available) return;
    const on = this.phase === 'in' && this.nearbyOn;
    const code = on ? this.live.circle?.code : undefined;
    const next = code ?? (on && !this.guest && AppState.currentState === 'active' ? 'listen' : '');
    if (next === this.air) return;
    this.air = next;
    nearby.advertise(code ?? null);
    nearby.scan(next === 'listen');
    if (next !== 'listen') this.near = null;
  }
  private heard = (code: string): void => {
    if (!/^[ER][0-9A-Z]{6}$/.test(code) || this.air !== 'listen' || this.refused.has(code) || this.near?.code === code) return;
    void new Api(SERVERS[regionOfCode(code)], keys).raw<{ host: string }>('GET', `/v1/circles/${code}`).then(({ host }) => {
      if (this.air !== 'listen') return;
      this.near = { code, host };
      this.tell();
    }, () => {});
  };
  dismissNear(): void {
    if (this.near) this.refused.add(this.near.code);
    this.near = null;
    this.tell();
  }

  /** The app came to the front. */
  awake(): void {
    if (this.phase !== 'in') return;
    this.tuneAir();
    this.live.hurry();
    this.guest?.live.hurry();
    void this.sync();
  }

  async leave(tellServer = true): Promise<void> {
    if (this.phase !== 'in') return;
    this.phase = 'out';
    this.nearbyOn = this.wakeOn = this.tapped = false;
    this.tuneAir();
    if (this.timer) clearInterval(this.timer);
    this.leaveCircle(false);
    this.live.close();
    this.engine.stop();
    if (tellServer) await this.api.call('POST', '/v1/auth/logout').catch(() => {});
    await this.api.leave();
    await this.library.saved();
    await this.downloads.forget().catch(() => {});
    await this.db.clear();
    this.names.clear();
    this.links.clear();
    this.me = this.drift = null;
    this.tell();
  }

  change(...list: Omit<Change, 'id'>[]): void {
    this.library.change(...list);
    void this.sync();
  }

  // Settings travel with the account.
  setting<T>(key: string, otherwise: T): T {
    const e = this.phase === 'in' ? this.library.state.entries.get(entryKey('setting', key)) : undefined;
    return e && !e.deleted && e.value !== null ? (e.value as T) : otherwise;
  }
  set(key: string, value: unknown): void {
    this.change({ op: 'entry.put', kind: 'setting', key, value });
  }
  entries(kind: Entry['kind']): Entry[] {
    return [...this.library.state.entries.values()].filter((e) => e.kind === kind && !e.deleted).sort((a, b) => (a.changed_at < b.changed_at ? 1 : -1));
  }

  isLiked(ref: string): boolean {
    const e = this.library.state.entries.get(entryKey('like', ref));
    return !!e && !e.deleted;
  }
  toggleLike(ref: string): void {
    this.change({ op: this.isLiked(ref) ? 'entry.delete' : 'entry.put', kind: 'like', key: ref });
  }
  dislike(ref: string): void {
    this.change({ op: 'entry.put', kind: 'dislike', key: ref });
    if (this.player.current?.ref === ref) this.press({ op: 'next' });
  }

  items(playlist: string) {
    return [...this.library.state.items.values()].filter((i) => i.playlist_id === playlist && !i.deleted).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1));
  }
  addToPlaylist(playlist: string, refs: string[]): void {
    const last = this.items(playlist).pop()?.position ?? '';
    const places = spread(last, '', refs.length);
    this.change(...refs.map((ref, i) => ({ op: 'item.add', target: newId(this.me!.region), playlist_id: playlist, ref, position: places[i]! }) as const));
  }
  newPlaylist(name: string, refs: string[] = []): string {
    const id = newId(this.me!.region);
    this.change({ op: 'playlist.put', target: id, name });
    if (refs.length) this.addToPlaylist(id, refs);
    return id;
  }

  fileTrack(f: FileTrack): Track {
    return { ref: `lib:${f.id}`, title: f.title || f.file_name, artist: f.artist, album: f.album, duration_ms: f.duration_ms, genre: f.genre, rules: FILE_RULES };
  }

  /** What is known about a track right now. Unknown ones are asked for, and the screens are told later. */
  track(ref: string): Track | undefined {
    if (ref.startsWith('lib:')) {
      const f = this.library.state.tracks.get(ref.slice(4));
      if (f) return this.fileTrack(f);
      const g = this.guest?.live.titles[ref];
      return g && { ref, title: g.title, artist: g.artist, duration_ms: g.duration_ms, rules: { ...FILE_RULES, offline: false } };
    }
    const known = this.names.get(ref);
    if (!known || known.until < Date.now()) this.ask(ref);
    return known?.track;
  }

  learn(tracks: Track[]): void {
    // Sources that forbid keeping names are remembered for a short while and only in memory.
    for (const track of tracks) this.names.set(track.ref, { track, until: Date.now() + (track.rules.store ? 24 * 3600_000 : 10 * 60_000) });
  }

  private wanted = new Set<string>();
  private ask(ref: string): void {
    if (this.asking.has(ref) || this.wanted.has(ref)) return;
    this.wanted.add(ref);
    if (this.wanted.size > 1) return;
    setTimeout(() => {
      const refs = [...this.wanted].slice(0, 500);
      refs.forEach((r) => this.wanted.delete(r));
      const work = this.api.call<Record<string, Track>>('POST', '/v1/tracks', { refs }).then((found) => this.learn(Object.values(found)), () => {}).then(() => {
        // The missing ones are not asked about again at once.
        setTimeout(() => refs.forEach((r) => this.asking.delete(r)), 30_000);
        this.tell();
      });
      refs.forEach((r) => this.asking.set(r, work));
    }, 30);
  }

  mayDownload(ref: string): boolean {
    return files.canDownload && (ref.startsWith('lib:') || ref.startsWith('artist:'));
  }

  private async link(ref: string, quality: string): Promise<string> {
    const key = `${quality} ${ref}`;
    const have = this.links.get(key);
    if (have && have.until > Date.now() + 60_000) return have.url;
    const link = await this.api.call<{ url: string; expires_at: string }>('GET', `/v1/stream/${encodeURIComponent(ref)}?quality=${quality}`);
    this.links.set(key, { url: link.url, until: Date.parse(link.expires_at) });
    return link.url;
  }

  /** A cover that is known already, or undefined while it is on the way. */
  cover(ref: string): string | null | undefined {
    if (!ref.startsWith('lib:')) return this.names.get(ref)?.track.cover ?? null;
    const f = this.library.state.tracks.get(ref.slice(4));
    if (!f?.has_cover) return null;
    // One picture for the whole album.
    const key = f.album ? `cover ${f.album_artist || f.artist}\n${f.album}` : `cover ${ref}`;
    const have = this.links.get(key);
    if (have && have.until > Date.now()) return have.url || null;
    this.links.set(key, { url: '', until: Date.now() + 30_000 });
    void this.link(ref, 'cover').then((url) => {
      this.links.set(key, { url, until: Date.now() + 5 * 3600_000 });
      this.tell();
    }, () => {});
    return undefined;
  }

  private async source(qid: string, ref: string): Promise<Source | null> {
    const saved = this.downloads.saved.get(ref);
    const file = saved && (await files.local(saved.path));
    if (!file && ref.startsWith('lib:') && this.guest) return null; // the host's own file
    let url = file;
    if (!url) {
      const f = ref.startsWith('lib:') ? this.library.state.tracks.get(ref.slice(4)) : undefined;
      const wish = this.setting<string>('quality', 'high');
      // Not every device can play every original; the converted one plays everywhere.
      const quality = wish === 'original' && (!f || ['mp3', 'flac', 'aac'].includes(f.codec)) ? 'original' : wish === 'low' ? 'low' : 'high';
      url = await this.link(ref, quality);
    }
    const t = this.track(ref);
    const gain = ref.startsWith('lib:') ? (this.library.state.tracks.get(ref.slice(4))?.gain_db ?? 0) : 0;
    return { qid, ref, url, gainDb: gain, durationMs: t?.duration_ms ?? 0, title: t?.title ?? 'We1ssMusic', artist: t?.artist ?? '', album: t?.album ?? '', artwork: this.cover(ref) ?? null };
  }

  private remember(p: Played): void {
    if (this.guest || !this.setting('history', true)) return;
    const id = newId('p');
    const play = { id, ref: p.ref, played_at: new Date(p.playedAt).toISOString(), listened_ms: p.listenedMs, duration_ms: p.durationMs, skipped: p.skipped, shared: p.shared };
    void this.db.write([{ table: 'plays', id, value: play }]).then(() => this.sendPlays()).catch(() => {});
  }
  private async sendPlays(): Promise<void> {
    const rows = (await this.db.load<object>('plays')).slice(0, 500);
    if (rows.length === 0) return;
    await this.api.call('POST', '/v1/plays', { plays: rows.map(([, play]) => play) });
    await this.db.write(rows.map(([id]) => ({ table: 'plays' as const, id, value: null })));
  }

  // Drift: music that does not end.
  async startDrift(settings: DriftSettings): Promise<void> {
    if (this.guest) return;
    const refs = await this.askDrift(settings, []);
    if (refs.length === 0) {
      this.say(this.t('driftEmpty'), true);
      return;
    }
    this.press({ op: 'set', refs });
    this.drift = { ...settings, on: true };
    this.tell();
  }
  private async askDrift(settings: DriftSettings, exclude: string[]): Promise<string[]> {
    let picks: Pick[];
    try {
      picks = await this.api.call<Pick[]>('POST', '/v1/wave', { ...settings, exclude, limit: 20 });
    } catch (e) {
      if (!isAway(e)) throw e;
      // Without a network the wave is made of what is on the device.
      const saved = [...this.downloads.saved.keys()].filter((r) => !exclude.includes(r));
      return saved.sort(() => Math.random() - 0.5).slice(0, 20);
    }
    this.learn(picks);
    picks.forEach((p) => this.reasons.set(p.ref, p.reason));
    return picks.map((p) => p.ref);
  }
  private async moreDrift(): Promise<void> {
    if (!this.drift?.on || this.driftBusy || !this.player.here) return;
    this.driftBusy = true;
    try {
      const more = await this.askDrift(this.drift, this.player.state.queue.slice(-200).map((q) => q.ref));
      if (more.length && this.drift?.on) await this.player.do({ op: 'add', refs: more });
    } catch (e) {
      console.warn('drift', e);
    } finally {
      // Not more often than the server allows, whatever happens to the queue.
      setTimeout(() => (this.driftBusy = false), 5000);
    }
  }

  // A Circle of somebody else.
  async joinCircle(code: string): Promise<void> {
    code = code.trim().toUpperCase().replace(/[\s-]/g, '');
    if (!/^[ER][0-9A-Z]{6}$/.test(code)) throw new ApiError('circle_not_found', 404);
    this.leaveCircle(false);
    if (this.player.state.playing && this.player.here) await this.player.do({ op: 'pause' }).catch(() => {});
    const hello = async () => {
      const { ticket } = await this.api.call<{ ticket: string }>('POST', '/v1/circles/ticket', { code });
      const passes = new Map(await this.db.load<string>('meta'));
      // The pass of the last host: friends usually drive together more than once.
      return { circle: code, ticket, pass: passes.get('pass') };
    };
    const live = new Live(() => socket(SERVERS[regionOfCode(code)]), hello);
    live.onState = this.tell;
    live.onOnline = this.tell;
    live.onPass = (pass) => void this.db.write([{ table: 'meta', id: 'pass', value: pass }]);
    live.onOver = (reason) => {
      if (this.guest?.live !== live) return;
      this.leaveCircle(false);
      this.say(this.t(reason === 'removed' ? 'circleRemoved' : reason === 'ended' ? 'circleOver' : errorKey(reason)), reason !== 'ended');
    };
    this.player.suspend();
    // In a remote Circle this device sounds too: an empty device id is the sign the server leaves for guests.
    const player = this.makePlayer(live, () => (live.circle?.remote ? '' : 'guest'));
    this.guest = { live, player, code };
    this.near = null;
    this.tuneAir();
    live.open();
    this.tell();
  }
  leaveCircle(tellHost = true): void {
    if (!this.guest) return;
    this.guest.live.close(tellHost);
    this.guest.player.suspend();
    this.guest = null;
    this.player.resume();
    this.tuneAir();
    this.tell();
  }
}

export const app = new App();
export const isDesktop = inTauri;
export type { Region };
