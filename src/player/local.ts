import { type Command, type Playback, type QueueItem, positionAt } from '@/player/types';

/**
 * The queue while there is no connection. The same rules as on the server (internal/playback/state.go);
 * when the connection is back the server gets the result as one "claim".
 */
export function applyLocal(s: Playback, c: Command, now: number, newId: () => string, random = Math.random): Playback {
  const at = (position: number) => ({ position_ms: Math.max(0, position), at: new Date(now).toISOString() });
  const index = s.queue.findIndex((i) => i.qid === s.current);
  const make = (refs: string[], order: number): QueueItem[] => refs.map((ref, i) => ({ qid: newId(), ref, order: order + i }));
  const next: Playback = { ...s, version: s.version + 1 };
  const choose = (i: number) => Object.assign(next, { current: s.queue[i]!.qid }, at(0));
  const step = (by: number, pressed: boolean): boolean => {
    if (index < 0) return false;
    if (s.repeat === 'one' && !pressed) return true;
    let to = index + by;
    if (to < 0 || to >= s.queue.length) {
      if (s.repeat !== 'all') return false;
      to = (to + s.queue.length) % s.queue.length;
    }
    next.current = s.queue[to]!.qid;
    return true;
  };
  const shuffled = (queue: QueueItem[], current: string): QueueItem[] => {
    const rest = queue.filter((i) => i.qid !== current);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [rest[i], rest[j]] = [rest[j]!, rest[i]!];
    }
    return [...queue.filter((i) => i.qid === current), ...rest];
  };

  switch (c.op) {
    case 'set': {
      if (!c.refs?.length) return s;
      const queue = make(c.refs, 0);
      next.current = queue[c.index ?? 0]!.qid;
      next.queue = s.shuffle ? shuffled(queue, next.current) : queue;
      return Object.assign(next, at(c.position_ms ?? 0), { playing: true, started_at: new Date(now).toISOString() });
    }
    case 'play':
      if (index < 0 && !s.queue.length) return s;
      if (index < 0) choose(0);
      else Object.assign(next, at(positionAt(s, now)));
      if (!s.playing) next.started_at = new Date(now).toISOString();
      return { ...next, playing: true };
    case 'pause':
      return { ...next, ...at(positionAt(s, now)), playing: false };
    case 'seek':
      return index < 0 ? s : { ...next, ...at(c.position_ms ?? 0) };
    case 'jump': {
      const to = s.queue.findIndex((i) => i.qid === c.qid);
      if (to < 0) return s;
      choose(to);
      return { ...next, playing: true };
    }
    case 'next':
      return step(1, true) ? { ...next, ...at(0) } : s;
    case 'previous':
      if (positionAt(s, now) <= 3000) step(-1, true);
      return { ...next, ...at(0) };
    case 'add':
    case 'add_next': {
      const added = make(c.refs ?? [], Math.max(0, ...s.queue.map((i) => i.order + 1)));
      const place = c.op === 'add_next' && index >= 0 ? index + 1 : s.queue.length;
      next.queue = [...s.queue.slice(0, place), ...added, ...s.queue.slice(place)];
      if (index < 0 && next.queue[0]) Object.assign(next, { current: next.queue[0].qid }, at(0));
      return next;
    }
    case 'remove': {
      const gone = s.queue.findIndex((i) => i.qid === c.qid);
      if (gone < 0) return s;
      next.queue = s.queue.filter((i) => i.qid !== c.qid);
      if (gone === index) {
        const after = s.queue[gone + 1];
        Object.assign(next, at(0), { current: (after ?? s.queue[gone - 1])?.qid ?? '', playing: s.playing && !!after });
      }
      return next;
    }
    case 'move': {
      const item = s.queue.find((i) => i.qid === c.qid);
      const rest = s.queue.filter((i) => i.qid !== c.qid);
      const place = c.after ? rest.findIndex((i) => i.qid === c.after) + 1 : 0;
      if (!item || (c.after && place === 0)) return s;
      next.queue = [...rest.slice(0, place), item, ...rest.slice(place)];
      return next;
    }
    case 'clear':
      next.queue = s.queue.slice(0, index + 1);
      return next;
    case 'repeat':
      return { ...next, repeat: c.value ?? 'none' };
    case 'shuffle':
      if (s.shuffle === !!c.on) return s;
      return { ...next, shuffle: !!c.on, queue: c.on ? shuffled(s.queue, s.current) : [...s.queue].sort((a, b) => a.order - b.order) };
    case 'volume':
      return { ...next, volume: Math.max(0, Math.min(100, c.volume ?? 100)) };
    case 'report':
      if (!s.queue.some((i) => i.qid === c.qid)) return s;
      return { ...next, current: c.qid!, playing: !!c.playing, ...at(c.position_ms ?? 0) };
    case 'ended':
      if (c.qid !== s.current) return s;
      return step(1, false) ? { ...next, ...at(0) } : { ...next, ...at(0), playing: false };
    default:
      return s;
  }
}
