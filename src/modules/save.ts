// Optional module: save and load JSON data in the browser (localStorage).

export interface SaveOptions {
  storage?: Storage;
  prefix?: string;
}

function getStorage(opts?: SaveOptions): Storage | null {
  try {
    return opts?.storage ?? globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function makeKey(name: string, opts?: SaveOptions): string {
  return `${opts?.prefix ?? 'better-three-js:'}${name}`;
}

/** Save a JSON-serializable value. Returns true on success. */
export function save(name: string, data: unknown, opts?: SaveOptions): boolean {
  const s = getStorage(opts);
  if (!s) return false;
  try {
    s.setItem(makeKey(name, opts), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** Load a saved value, or `fallback` when it is missing or broken. */
export function load<T>(name: string, fallback: T, opts?: SaveOptions): T {
  const s = getStorage(opts);
  if (!s) return fallback;
  try {
    const raw = s.getItem(makeKey(name, opts));
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function remove(name: string, opts?: SaveOptions): void {
  const s = getStorage(opts);
  try {
    s?.removeItem(makeKey(name, opts));
  } catch {
    /* ignore */
  }
}

export function has(name: string, opts?: SaveOptions): boolean {
  const s = getStorage(opts);
  try {
    return !!s && s.getItem(makeKey(name, opts)) !== null;
  } catch {
    return false;
  }
}
