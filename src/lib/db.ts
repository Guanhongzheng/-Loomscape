/**
 * Minimal IndexedDB layer. Workspace data, keys and local guest identities
 * stay in this browser. Cloud accounts and social data live in Supabase.
 */

export const STORES = {
  users: 'users',
  providers: 'providers',
  memories: 'memories',
  projects: 'projects',
  projectSummaries: 'projectSummaries',
  projectVersions: 'projectVersions',
  chats: 'chats',
  chatSummaries: 'chatSummaries',
  assets: 'assets',
  assetBlobs: 'assetBlobs',
  outbox: 'outbox',
  prefs: 'prefs',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

/**
 * Every store uses an in-line key, so a record missing its key path cannot be
 * written at all. Keeping the map in one place lets `put` fail with a message
 * that names the field instead of surfacing a bare DOMException.
 */
export const KEY_PATHS: Record<StoreName, string> = {
  users: 'id',
  providers: 'channel',
  memories: 'id',
  projects: 'id',
  projectSummaries: 'id',
  projectVersions: 'id',
  chats: 'id',
  chatSummaries: 'id',
  assets: 'id',
  assetBlobs: 'id',
  outbox: 'id',
  prefs: 'key',
};

const DB_NAME = 'loomscape';
/**
 * v2: providers moved from an `id` key to `channel`.
 * v3: `chats` keeps chat transcripts, so a reload no longer loses them.
 * v4: local social stores moved to Supabase and are removed.
 * v5: asset blobs, lightweight list summaries, project versions and the
 * offline social outbox. Summaries and versions are separate stores so list
 * screens never deserialize a project's media or a chat's full transcript.
 */
const DB_VERSION = 5;

let connection: Promise<IDBDatabase> | null = null;
let handle: IDBDatabase | null = null;
/**
 * Monotonic local-write counter. Derived indexes use it to notice that the
 * underlying rows changed without subscribing to every store.
 */
let writeEpoch = 0;

export function dbWriteEpoch(): number {
  return writeEpoch;
}

/** Drops and closes the cached connection; used by tests and after upgrades. */
export function resetConnection(): void {
  try {
    handle?.close();
  } catch {
    // already closed
  }
  handle = null;
  connection = null;
  writeEpoch += 1;
}

function createProviders(db: IDBDatabase): void {
  db.createObjectStore(STORES.providers, { keyPath: KEY_PATHS.providers });
}

function upgrade(db: IDBDatabase, oldVersion: number): void {
  if (!db.objectStoreNames.contains(STORES.users)) {
    const users = db.createObjectStore(STORES.users, { keyPath: KEY_PATHS.users });
    users.createIndex('email', 'email', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.memories)) {
    const memories = db.createObjectStore(STORES.memories, { keyPath: KEY_PATHS.memories });
    memories.createIndex('createdAt', 'createdAt');
    memories.createIndex('owner', 'owner');
  }
  if (!db.objectStoreNames.contains(STORES.projects)) {
    const projects = db.createObjectStore(STORES.projects, { keyPath: KEY_PATHS.projects });
    projects.createIndex('kind', 'kind');
    projects.createIndex('owner', 'owner');
    projects.createIndex('updatedAt', 'updatedAt');
  }
  if (!db.objectStoreNames.contains(STORES.prefs)) {
    db.createObjectStore(STORES.prefs, { keyPath: KEY_PATHS.prefs });
  }
  if (!db.objectStoreNames.contains(STORES.chats)) {
    const chats = db.createObjectStore(STORES.chats, { keyPath: KEY_PATHS.chats });
    chats.createIndex('updatedAt', 'updatedAt');
    chats.createIndex('owner', 'owner');
  }
  if (!db.objectStoreNames.contains(STORES.projectSummaries)) {
    const summaries = db.createObjectStore(STORES.projectSummaries, {
      keyPath: KEY_PATHS.projectSummaries,
    });
    summaries.createIndex('owner', 'owner');
    summaries.createIndex('updatedAt', 'updatedAt');
    summaries.createIndex('kind', 'kind');
  }
  if (!db.objectStoreNames.contains(STORES.chatSummaries)) {
    const summaries = db.createObjectStore(STORES.chatSummaries, {
      keyPath: KEY_PATHS.chatSummaries,
    });
    summaries.createIndex('owner', 'owner');
    summaries.createIndex('updatedAt', 'updatedAt');
  }
  if (!db.objectStoreNames.contains(STORES.assets)) {
    const assets = db.createObjectStore(STORES.assets, { keyPath: KEY_PATHS.assets });
    assets.createIndex('owner', 'owner');
    assets.createIndex('projectId', 'projectId');
    assets.createIndex('createdAt', 'createdAt');
    assets.createIndex('kind', 'kind');
  }
  if (!db.objectStoreNames.contains(STORES.assetBlobs)) {
    db.createObjectStore(STORES.assetBlobs, { keyPath: KEY_PATHS.assetBlobs });
  }
  if (!db.objectStoreNames.contains(STORES.projectVersions)) {
    const versions = db.createObjectStore(STORES.projectVersions, {
      keyPath: KEY_PATHS.projectVersions,
    });
    versions.createIndex('projectId', 'projectId');
    versions.createIndex('createdAt', 'createdAt');
  }
  if (!db.objectStoreNames.contains(STORES.outbox)) {
    const outbox = db.createObjectStore(STORES.outbox, { keyPath: KEY_PATHS.outbox });
    outbox.createIndex('owner', 'owner');
    outbox.createIndex('createdAt', 'createdAt');
  }

  // v4 removed browser-local social data; cloud social uses Supabase instead.
  if (oldVersion < 4) {
    for (const legacy of ['conversations', 'messages', 'contacts']) {
      if (db.objectStoreNames.contains(legacy)) db.deleteObjectStore(legacy);
    }
  }

  // v1 declared `providers` with keyPath `id`, but endpoints are keyed by
  // channel, so every write failed. A key path cannot be altered in place, and
  // no row could ever have been stored, so deleting the empty store is safe.
  if (oldVersion < 2 && db.objectStoreNames.contains(STORES.providers)) {
    db.deleteObjectStore(STORES.providers);
  }
  if (!db.objectStoreNames.contains(STORES.providers)) {
    createProviders(db);
  }
}

function open(): Promise<IDBDatabase> {
  if (connection) return connection;

  connection = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      upgrade(request.result, event.oldVersion ?? 0);
    };

    request.onsuccess = () => {
      const db = request.result;
      handle = db;
      db.onversionchange = () => {
        db.close();
        resetConnection();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Failed to open database'));
    request.onblocked = () => {
      // Another tab still holds the previous version. The request stays alive
      // and resolves once that tab closes, so nothing to do beyond logging.
      console.warn('[db] upgrade blocked by another tab');
    };
  });

  return connection;
}

function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = db.transaction(store, mode);
        } catch (error) {
          reject(error instanceof Error ? error : new Error('Failed to open transaction'));
          return;
        }

        let result: T;
        let failed: unknown = null;

        tx.oncomplete = () => {
          if (failed) reject(failed);
          else resolve(result);
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error(`Transaction failed on ${store}`));
        };
        tx.onabort = () => {
          reject(tx.error ?? new Error(`Transaction aborted on ${store}`));
        };

        try {
          const request = work(tx.objectStore(store));
          request.onsuccess = () => {
            result = request.result as T;
          };
          request.onerror = () => {
            // Let the abort handler reject; stop the default error event so the
            // browser does not log an unhandled exception for a handled failure.
            failed = request.error ?? new Error(`IndexedDB request failed on ${store}`);
            tx.abort();
          };
        } catch (error) {
          failed = error;
          try {
            tx.abort();
          } catch {
            reject(error);
          }
        }
      }),
  );
}

function assertKeyPath(store: StoreName, value: unknown): void {
  const path = KEY_PATHS[store];
  if (!value || typeof value !== 'object') {
    throw new Error(`写入 ${store} 的值必须是对象`);
  }
  const key = (value as Record<string, unknown>)[path];
  if (key === undefined || key === null || key === '') {
    throw new Error(`写入 ${store} 的记录缺少主键字段 "${path}"`);
  }
}

/** Async so a missing key surfaces as a rejection rather than a sync throw. */
export async function put<T>(
  store: StoreName,
  value: T,
  key?: IDBValidKey,
): Promise<IDBValidKey> {
  assertKeyPath(store, value);
  const result = await run<IDBValidKey>(store, 'readwrite', (s) =>
    key === undefined ? s.put(value as unknown as object) : s.put(value as unknown as object, key),
  );
  writeEpoch += 1;
  return result;
}

/**
 * Writes metadata and its companion blob (or a project and its summary) in one
 * transaction so a full disk cannot leave half an asset behind.
 */
export async function putMany(
  entries: Array<{ store: StoreName; value: unknown }>,
): Promise<void> {
  if (entries.length === 0) return;
  for (const entry of entries) assertKeyPath(entry.store, entry.value);
  const db = await open();
  const stores = Array.from(new Set(entries.map((entry) => entry.store)));
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('批量写入失败'));
    tx.onabort = () => reject(tx.error ?? new Error('批量写入被中止'));
    try {
      for (const entry of entries) {
        tx.objectStore(entry.store).put(entry.value as object);
      }
    } catch (error) {
      reject(error);
      try {
        tx.abort();
      } catch {
        // the transaction already failed synchronously
      }
    }
  });
  writeEpoch += 1;
}

export function get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  return run<T | undefined>(store, 'readonly', (s) => s.get(key));
}

export function all<T>(store: StoreName): Promise<T[]> {
  return run<T[]>(store, 'readonly', (s) => s.getAll());
}

/** Reads a single index range without touching the rest of the store. */
export function byIndex<T>(
  store: StoreName,
  index: string,
  query: IDBValidKey | IDBKeyRange,
): Promise<T[]> {
  return run<T[]>(store, 'readonly', (s) => s.index(index).getAll(query));
}

export function remove(store: StoreName, key: IDBValidKey): Promise<void> {
  return run<undefined>(store, 'readwrite', (s) => s.delete(key)).then(() => {
    writeEpoch += 1;
  });
}

export function clear(store: StoreName): Promise<void> {
  return run<undefined>(store, 'readwrite', (s) => s.clear()).then(() => {
    writeEpoch += 1;
  });
}

export async function getPref<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await get<{ key: string; value: T }>(STORES.prefs, key);
    return row ? row.value : fallback;
  } catch {
    return fallback;
  }
}

export async function setPref<T>(key: string, value: T): Promise<void> {
  await put(STORES.prefs, { key, value });
}
