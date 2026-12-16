import { sanitizeSharedFileName, selectSharedFiles } from "./shareFilePolicy";
import { createSerialWriteQueue } from "./serialWriteQueue";

export const SHARED_INBOX_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface SharedInboxRecord {
  text: string | null;
  files: File[];
  failed: string[];
  createdAt: number;
}

interface StoredSharedFile {
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
}

interface StoredSharedInbox {
  text: string | null;
  files: StoredSharedFile[];
  failed: string[];
  createdAt?: number;
}

const DATABASE_NAME = "hermes-web-share-inbox";
const STORE_NAME = "inbox";
const RECORD_KEY = "pending";

export function isSharedInboxExpired(createdAt: unknown, now = Date.now()): boolean {
  return typeof createdAt !== "number" || !Number.isFinite(createdAt) ||
    createdAt <= 0 || now - createdAt > SHARED_INBOX_MAX_AGE_MS;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Share inbox database request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Share inbox transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Share inbox transaction aborted"));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable"));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open the share inbox"));
    request.onblocked = () => reject(new Error("Share inbox database upgrade is blocked by another tab"));
  });
}

function toStoredFile(file: File): StoredSharedFile {
  return {
    name: file.name,
    type: file.type || "application/octet-stream",
    lastModified: file.lastModified,
    blob: file
  };
}

function fromStoredFile(file: StoredSharedFile): File | null {
  if (!file || !(file.blob instanceof Blob) || typeof file.name !== "string") return null;
  return new File([file.blob], sanitizeSharedFileName(file.name), {
    type: typeof file.type === "string" ? file.type : "application/octet-stream",
    lastModified: Number.isFinite(file.lastModified) ? file.lastModified : Date.now()
  });
}

/** Removes only expired, staged share data; it never touches the live composer or its in-memory files. */
export async function cleanupExpiredSharedInbox(now = Date.now()): Promise<boolean> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(RECORD_KEY);
    let removed = false;
    request.addEventListener("success", () => {
      const value = request.result;
      if (value && typeof value === "object" &&
        isSharedInboxExpired((value as StoredSharedInbox).createdAt, now)) {
        store.delete(RECORD_KEY);
        removed = true;
      }
    });
    await Promise.all([requestResult(request), transactionDone(transaction)]);
    return removed;
  } finally {
    database.close();
  }
}

/** Reads without deleting: the composer owns the share until the user removes or sends it. */
export async function readSharedInbox(): Promise<SharedInboxRecord | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(RECORD_KEY);
    let expired = false;
    request.addEventListener("success", () => {
      const value = request.result;
      if (value && typeof value === "object" &&
        isSharedInboxExpired((value as StoredSharedInbox).createdAt)) {
        store.delete(RECORD_KEY);
        expired = true;
      }
    });
    const [value] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    if (!value || typeof value !== "object" || expired) return null;
    const stored = value as StoredSharedInbox;
    const restored = Array.isArray(stored.files)
      ? stored.files.map(fromStoredFile).filter((file): file is File => file !== null)
      : [];
    const selection = selectSharedFiles(restored);
    const files = selection.accepted;
    const text = typeof stored.text === "string" && stored.text.trim() ? stored.text : null;
    const failed = [
      ...(Array.isArray(stored.failed)
        ? stored.failed.filter((name): name is string => typeof name === "string")
        : []),
      ...selection.failed
    ].slice(0, 8);
    return text || files.length || failed.length
      ? { text, files, failed, createdAt: stored.createdAt as number }
      : null;
  } finally {
    database.close();
  }
}

/** Replaces the one-shot inbox record; null removes it after every item has been consumed. */
async function writeSharedInboxNow(record: SharedInboxRecord | null): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    if (!record || (!record.text?.trim() && record.files.length === 0 && record.failed.length === 0)) {
      store.delete(RECORD_KEY);
    } else {
      const selection = selectSharedFiles(record.files);
      const safeFiles = selection.accepted.map(file => {
        const name = sanitizeSharedFileName(file.name);
        return name === file.name ? file : new File([file], name, {
          type: file.type || "application/octet-stream",
          lastModified: file.lastModified
        });
      });
      const stored: StoredSharedInbox = {
        text: record.text?.trim() ? record.text : null,
        files: safeFiles.map(toStoredFile),
        failed: [...record.failed, ...selection.failed].slice(0, 8),
        createdAt: Number.isFinite(record.createdAt) && record.createdAt > 0 ? record.createdAt : Date.now()
      };
      store.put(stored, RECORD_KEY);
    }
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}


/**
 * IndexedDB serializes transactions, but async database opens can otherwise reorder
 * concurrent writes from one tab. Snapshot each request and commit them in invocation order.
 */
const enqueueSharedInboxWrite = createSerialWriteQueue(
  writeSharedInboxNow,
  (record: SharedInboxRecord | null): SharedInboxRecord | null => record
    ? {
        text: record.text,
        files: [...record.files],
        failed: [...record.failed],
        createdAt: record.createdAt
      }
    : null
);

export function writeSharedInbox(record: SharedInboxRecord | null): Promise<void> {
  return enqueueSharedInboxWrite(record);
}
