import { inTauri, invoke } from '@/lib/desktop';
import type { Files, Picked } from '@/services/files.types';

function choose(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    Object.assign(input, { type: 'file', accept, multiple });
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export const fromFile = (f: File): Picked => ({ name: f.name, size: f.size, read: async (from, to) => new Uint8Array(await f.slice(from, to).arrayBuffer()) });
export const AUDIO = '.mp3,.flac,.m4a,.ogg,.opus,.wav';

export const files: Files = {
  canDownload: inTauri,
  pick: async () => (await choose(AUDIO, true)).map(fromFile),
  async pickOne(extensions) {
    const [f] = await choose(extensions.join(), false);
    return f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null;
  },
  async download(id, url, onProgress) {
    onProgress(0);
    const done = await invoke<{ path: string; size: number }>('file_download', { id, url });
    onProgress(1);
    return done;
  },
  local: (path) => (inTauri ? invoke<string | null>('file_local', { path }) : Promise.resolve(null)),
  remove: (path) => (inTauri ? invoke('file_remove', { path }) : Promise.resolve()),
  clear: () => (inTauri ? invoke('file_clear') : Promise.resolve()),
};
