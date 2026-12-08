export interface PendingAttachmentDescriptor {
  name: string;
  mimeType: string;
  size: number;
}

interface StoredAttachment {
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
}

export interface PendingAttachmentPersistence {
  readonly durable: boolean;
  save(sendId: string, files: readonly File[]): Promise<void>;
  load(sendId: string): Promise<readonly StoredAttachment[] | null>;
  listKeys(): Promise<readonly string[]>;
  remove(sendId: string): Promise<void>;
}

function validSendId(sendId: string): void {
  if (!sendId.trim() || sendId.length > 256) throw new TypeError("Invalid pending-send attachment key");
}

function toStoredAttachment(file: File): StoredAttachment {
  return {
    name: file.name,
    type: file.type || "application/octet-stream",
    lastModified: file.lastModified,
    blob: file
  };
}

/** Stores the original bytes separately from the JSON send receipt. */
export class PendingAttachmentStore {
  constructor(private readonly persistence: PendingAttachmentPersistence) {}

  get durable(): boolean {
    return this.persistence.durable;
  }

  async save(sendId: string, files: readonly File[]): Promise<void> {
    validSendId(sendId);
    if (files.length === 0) return;
    await this.persistence.save(sendId, files);
  }

  async restore(
    sendId: string,
    expected: readonly PendingAttachmentDescriptor[]
  ): Promise<File[] | null> {
    validSendId(sendId);
    if (expected.length === 0) return [];
    const stored = await this.persistence.load(sendId);
    if (!stored || stored.length !== expected.length) return null;

    const restored: File[] = [];
    for (let index = 0; index < expected.length; index += 1) {
      const item = stored[index];
      const descriptor = expected[index];
      if (
        !item || !descriptor ||
        !(item.blob instanceof Blob) ||
        item.name !== descriptor.name ||
        item.blob.size !== descriptor.size ||
        item.type !== descriptor.mimeType
      ) return null;
      restored.push(new File([item.blob], item.name, {
        type: item.type,
        lastModified: item.lastModified
      }));
    }
    return restored;
  }

  async remove(sendId: string): Promise<void> {
    validSendId(sendId);
    await this.persistence.remove(sendId);
  }

  /** Remove byte snapshots whose receipt no longer exists (crash-safe orphan cleanup). */
  async prune(activeSendIds: ReadonlySet<string>): Promise<void> {
    for (const sendId of await this.persistence.listKeys()) {
      if (!activeSendIds.has(sendId)) await this.persistence.remove(sendId);
    }
  }
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Attachment transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Attachment transaction aborted"));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Attachment database request failed"));
  });
}

/** Browser-origin IndexedDB storage. Blob bytes never enter localStorage or the send JSON. */
export class IndexedDbPendingAttachmentPersistence implements PendingAttachmentPersistence {
  readonly durable = true;
  private database: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly databaseName = "hermes-web-attachment-bytes",
    private readonly storeName = "pending-attachments"
  ) {}

  async save(sendId: string, files: readonly File[]): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readwrite");
    const rows = files.map(toStoredAttachment);
    transaction.objectStore(this.storeName).put(rows, sendId);
    await transactionDone(transaction);
  }

  async load(sendId: string): Promise<readonly StoredAttachment[] | null> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readonly");
    const request = transaction.objectStore(this.storeName).get(sendId);
    const [value] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    return Array.isArray(value) ? value as StoredAttachment[] : null;
  }

  async listKeys(): Promise<readonly string[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readonly");
    const request = transaction.objectStore(this.storeName).getAllKeys();
    const [keys] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    return keys.filter((key): key is string => typeof key === "string");
  }

  async remove(sendId: string): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readwrite");
    transaction.objectStore(this.storeName).delete(sendId);
    await transactionDone(transaction);
  }

  close(): void {
    const pending = this.database;
    this.database = null;
    if (pending) void pending.then((database) => database.close()).catch(() => undefined);
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (this.database) return this.database;
    if (typeof indexedDB === "undefined") {
      return Promise.reject(new Error("IndexedDB is unavailable in this browser context"));
    }

    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(this.storeName)) {
          request.result.createObjectStore(this.storeName);
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          this.database = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        this.database = null;
        reject(request.error ?? new Error("Could not open the attachment database"));
      };
      request.onblocked = () => {
        this.database = null;
        reject(new Error("The attachment database upgrade is blocked by another tab"));
      };
    });
    this.database = opening;
    return opening;
  }
}

/** In-memory adapter for tests and browsers without IndexedDB; it is not reload-safe. */
export class MemoryPendingAttachmentPersistence implements PendingAttachmentPersistence {
  readonly durable = false;
  private readonly rows = new Map<string, StoredAttachment[]>();

  async save(sendId: string, files: readonly File[]): Promise<void> {
    this.rows.set(sendId, files.map(toStoredAttachment));
  }

  async load(sendId: string): Promise<readonly StoredAttachment[] | null> {
    const rows = this.rows.get(sendId);
    return rows ? [...rows] : null;
  }

  async listKeys(): Promise<readonly string[]> {
    return [...this.rows.keys()];
  }

  async remove(sendId: string): Promise<void> {
    this.rows.delete(sendId);
  }
}

export function createBrowserPendingAttachmentStore(): PendingAttachmentStore {
  return new PendingAttachmentStore(
    typeof indexedDB === "undefined"
      ? new MemoryPendingAttachmentPersistence()
      : new IndexedDbPendingAttachmentPersistence()
  );
}
