import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import { type Api, ApiError } from '@/data/api';
import type { Picked } from '@/services/files.types';

export interface Upload { name: string; size: number; share: number; state: 'waiting' | 'reading' | 'sending' | 'done' | 'failed'; error?: string; file: Picked }
interface Answer { track_id: string; state: string; part_size: number; parts: { number: number; url: string }[] }

export const EXTENSIONS = ['mp3', 'flac', 'm4a', 'ogg', 'opus', 'wav'];
const CHUNK = 1 << 20;

/** Sends files one after another. After a failure the same file continues from the parts that arrived. */
export class Uploads {
  list: Upload[] = [];
  onChange: () => void = () => {};
  onDone: () => void = () => {};
  private busy = false;

  constructor(private api: Api, private http: typeof fetch = (...a) => fetch(...a), private pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {}

  add(picked: Picked[]): void {
    for (const file of picked) {
      const known = EXTENSIONS.includes(file.name.split('.').pop()?.toLowerCase() ?? '');
      this.list.push({ name: file.name, size: file.size, share: 0, state: known ? 'waiting' : 'failed', error: known ? undefined : 'unsupported_format', file });
    }
    this.onChange();
    void this.run();
  }

  retry(u: Upload): void {
    Object.assign(u, { state: 'waiting', error: undefined, share: 0 });
    this.onChange();
    void this.run();
  }

  clear(): void {
    this.list = this.list.filter((u) => u.state !== 'done' && u.state !== 'failed');
    this.onChange();
  }

  private async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    for (let u; (u = this.list.find((x) => x.state === 'waiting')); ) {
      try {
        await this.send(u);
        u.state = 'done';
        this.onDone();
      } catch (e) {
        u.state = 'failed';
        u.error = e instanceof ApiError ? e.code : 'unavailable';
        // Without a network or space the rest would fail in the same way.
        if (u.error === 'quota_exceeded' || u.error === 'offline') this.list.filter((x) => x.state === 'waiting').forEach((x) => Object.assign(x, { state: 'failed', error: u!.error }));
      }
      this.onChange();
    }
    this.busy = false;
  }

  private async send(u: Upload): Promise<void> {
    u.state = 'reading';
    this.onChange();
    const hash = sha256.create();
    for (let at = 0; at < u.size; at += CHUNK) {
      hash.update(await u.file.read(at, Math.min(u.size, at + CHUNK)));
      if (at % (8 * CHUNK) === 0) await this.pause(0); // lets the screen breathe
    }
    const body = { name: u.name, size: u.size, sha256: bytesToHex(hash.digest()) };
    u.state = 'sending';
    for (let attempt = 0; ; attempt++) {
      const plan = await this.api.call<Answer>('POST', '/v1/uploads', body);
      if (plan.state !== 'uploading') {
        if (plan.state === 'failed') await this.api.call('POST', `/v1/tracks/${plan.track_id}/retry`);
        return; // the same file is in the library already
      }
      const total = Math.ceil(u.size / plan.part_size);
      let arrived = total - plan.parts.length;
      let failed = false;
      for (const part of plan.parts) {
        u.share = arrived / total;
        this.onChange();
        const from = (part.number - 1) * plan.part_size;
        const bytes = await u.file.read(from, Math.min(u.size, from + plan.part_size));
        const ok = await this.http(part.url, { method: 'PUT', body: bytes }).then((r) => r.ok, () => false);
        if (!ok) {
          failed = true;
          break;
        }
        arrived++;
      }
      if (!failed) {
        await this.api.call('POST', `/v1/uploads/${plan.track_id}/finish`);
        return;
      }
      if (attempt >= 4) throw new ApiError('offline', 0);
      await this.pause(1000 * 2 ** attempt);
    }
  }
}
