/** A file the person has chosen to upload. */
export interface Picked { name: string; size: number; read(from: number, to: number): Promise<Uint8Array<ArrayBuffer>> }

export interface Files {
  pick(): Promise<Picked[]>;
  pickOne(extensions: string[]): Promise<{ name: string; bytes: Uint8Array<ArrayBuffer> } | null>;
  /** Saves music for offline and returns a name to find it by later. */
  download(id: string, url: string, onProgress: (share: number) => void): Promise<{ path: string; size: number }>;
  /** The address for the player, or null when the file is gone. */
  local(path: string): Promise<string | null>;
  remove(path: string): Promise<void>;
  clear(): Promise<void>;
  readonly canDownload: boolean;
}
