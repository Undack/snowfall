/**
 * IndexedDB-backed TorStorage. Caches the Tor consensus + microdescriptors +
 * guard state so repeat visits bootstrap quickly (the first visit downloads
 * the consensus through Snowflake; subsequent visits reuse the cache).
 */
import type { TorStorage } from "../vendor/tor-js/tor_js.js";

const DB_NAME = "tor-snowflake";
const STORE = "kv";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export function createIndexedDbStorage(): TorStorage {
  return {
    get: (key) => withStore("readonly", (s) => s.get(key) as IDBRequest<string | null>),
    set: (key, value) => withStore("readwrite", (s) => s.put(value, key)).then(() => {}),
    delete: (key) => withStore("readwrite", (s) => s.delete(key)).then(() => {}),
    keys: async (prefix) => {
      const all = await withStore("readonly", (s) => s.getAllKeys());
      return all.filter((k): k is string => typeof k === "string" && k.startsWith(prefix));
    },
    getAll: async (prefix) => {
      const all = await withStore("readonly", (s) => s.getAllKeys());
      const out: [string, string][] = [];
      for (const k of all) {
        if (typeof k === "string" && k.startsWith(prefix)) {
          const v = await withStore("readonly", (s) => s.get(k) as IDBRequest<string | null>);
          if (v != null) out.push([k, v]);
        }
      }
      return out;
    },
    tryLock: async () => true,
    unlock: async () => {},
  };
}
