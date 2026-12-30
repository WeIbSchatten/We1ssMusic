// The bridge to the desktop shell. On phones and in a plain browser there is none.
interface Internals { invoke<T>(cmd: string, args?: object): Promise<T> }
export const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function invoke<T = void>(command: string, args?: object): Promise<T> {
  if (!inTauri) throw new Error('not a desktop app');
  return (window as unknown as { __TAURI_INTERNALS__: Internals }).__TAURI_INTERNALS__.invoke<T>(command, args);
}

export async function listen<T>(event: string, handler: (payload: T) => void): Promise<() => void> {
  const { listen: on } = await import('@tauri-apps/api/event');
  return on<T>(event, (e) => handler(e.payload));
}
