import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

import type { Files, Picked } from '@/services/files.types';

const folder = () => {
  const dir = new Directory(Paths.document, 'music');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

async function read(uri: string, from: number, to: number): Promise<Uint8Array<ArrayBuffer>> {
  const handle = new File(uri).open();
  try {
    handle.offset = from;
    return (await handle.readBytes(to - from)) as Uint8Array<ArrayBuffer>;
  } finally {
    handle.close();
  }
}

export const files: Files = {
  canDownload: true,
  async pick() {
    const res = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'application/ogg'], multiple: true, copyToCacheDirectory: true });
    if (res.canceled) return [];
    return res.assets.map((a): Picked => ({ name: a.name, size: a.size ?? new File(a.uri).size ?? 0, read: (from, to) => read(a.uri, from, to) }));
  },
  async pickOne() {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    const a = res.canceled ? undefined : res.assets[0];
    return a ? { name: a.name, bytes: (await new File(a.uri).bytes()) as Uint8Array<ArrayBuffer> } : null;
  },
  async download(id, url, onProgress) {
    const name = `${id.replace(/[^\w]/g, '_')}.m4a`;
    const part = new File(folder(), `${name}.part`);
    if (part.exists) part.delete();
    onProgress(0);
    await File.downloadFileAsync(url, part);
    const done = new File(folder(), name);
    if (done.exists) done.delete();
    part.move(done);
    onProgress(1);
    return { path: name, size: done.size ?? 0 };
  },
  async local(path) {
    const file = new File(folder(), path);
    return file.exists ? file.uri : null;
  },
  async remove(path) {
    const file = new File(folder(), path);
    if (file.exists) file.delete();
  },
  async clear() {
    folder().delete();
  },
};
