/**
 * Tiny promise wrapper over IndexedDB with versioned upgrades.
 * Falls back to an in-memory store if IndexedDB is unavailable (e.g. some private modes).
 */
export const DB_NAME = 'map-hoppers';
export const DB_VERSION = 1;

/** Each entry upgrades the database from version i to i+1. */
const upgrades: ((db: IDBDatabase, tx: IDBTransaction) => void)[] = [
  // v0 → v1
  (db) => {
    db.createObjectStore('profiles', { keyPath: 'id' });
    db.createObjectStore('meta');
  },
];

export interface KV {
  get<T>(store: string, key: string): Promise<T | undefined>;
  getAll<T>(store: string): Promise<T[]>;
  put(store: string, value: unknown, key?: string): Promise<void>;
  delete(store: string, key: string): Promise<void>;
  clear(store: string): Promise<void>;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

class IdbKV implements KV {
  constructor(private db: IDBDatabase) {}
  private store(name: string, mode: IDBTransactionMode) {
    return this.db.transaction(name, mode).objectStore(name);
  }
  get<T>(store: string, key: string) {
    return req<T | undefined>(this.store(store, 'readonly').get(key));
  }
  getAll<T>(store: string) {
    return req<T[]>(this.store(store, 'readonly').getAll() as IDBRequest<T[]>);
  }
  async put(store: string, value: unknown, key?: string) {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  }
  async delete(store: string, key: string) {
    await req(this.store(store, 'readwrite').delete(key));
  }
  async clear(store: string) {
    await req(this.store(store, 'readwrite').clear());
  }
}

export class MemoryKV implements KV {
  private data = new Map<string, Map<string, unknown>>();
  private s(name: string) {
    if (!this.data.has(name)) this.data.set(name, new Map());
    return this.data.get(name)!;
  }
  async get<T>(store: string, key: string) {
    return structuredClone(this.s(store).get(key)) as T | undefined;
  }
  async getAll<T>(store: string) {
    return [...this.s(store).values()].map((v) => structuredClone(v)) as T[];
  }
  async put(store: string, value: any, key?: string) {
    this.s(store).set(key ?? value.id, structuredClone(value));
  }
  async delete(store: string, key: string) {
    this.s(store).delete(key);
  }
  async clear(store: string) {
    this.s(store).clear();
  }
}

export async function openDb(): Promise<KV> {
  if (typeof indexedDB === 'undefined') return new MemoryKV();
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = (e) => {
        const from = e.oldVersion;
        for (let v = from; v < DB_VERSION; v++) upgrades[v](r.result, r.transaction!);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('IndexedDB blocked'));
    });
    return new IdbKV(db);
  } catch (err) {
    console.warn('IndexedDB unavailable, progress will not be saved', err);
    return new MemoryKV();
  }
}

export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
