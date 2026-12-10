export type ChatProjectionKind = "gateway_notice" | "review_summary" | "plugin_card";

export interface ChatPluginCardProjection {
  pluginId: string;
  cardId: string;
  directiveName: string | null;
  directiveAttrs: Record<string, string>;
}

export interface ChatLocalProjection {
  id: string;
  sessionId: string;
  kind: ChatProjectionKind;
  content: string;
  status: string;
  createdAt: number;
  pluginCard?: ChatPluginCardProjection;
}

export interface ChatProjectionPersistence {
  load(sessionId: string): Promise<readonly unknown[]>;
  save(sessionId: string, rows: readonly ChatLocalProjection[]): Promise<void>;
  remove(sessionId: string): Promise<void>;
  listSessionIds(): Promise<readonly string[]>;
}

const KINDS = new Set<ChatProjectionKind>(["gateway_notice", "review_summary", "plugin_card"]);
const MAX_CONTENT_LENGTH = 64 * 1024;
const MAX_SESSION_ID_LENGTH = 512;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clone<T>(value: T): T {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError("Chat projection data must be JSON serializable");
  return JSON.parse(serialized) as T;
}

function validateSessionId(sessionId: string): void {
  if (!sessionId.trim() || sessionId.length > MAX_SESSION_ID_LENGTH) {
    throw new TypeError("Invalid chat projection session id");
  }
}

function normalizePluginCard(value: unknown): ChatPluginCardProjection | undefined {
  if (!isRecord(value) || typeof value.pluginId !== "string" || !value.pluginId.trim() ||
    typeof value.cardId !== "string" || !value.cardId.trim()) return undefined;
  const directiveAttrs: Record<string, string> = {};
  if (isRecord(value.directiveAttrs)) {
    for (const [key, item] of Object.entries(value.directiveAttrs).slice(0, 50)) {
      if (typeof item === "string") directiveAttrs[key.slice(0, 128)] = item.slice(0, 4096);
    }
  }
  return {
    pluginId: value.pluginId.slice(0, 256),
    cardId: value.cardId.slice(0, 256),
    directiveName: typeof value.directiveName === "string" ? value.directiveName.slice(0, 256) : null,
    directiveAttrs
  };
}

function normalizeProjection(value: unknown, sessionId: string): ChatLocalProjection | null {
  if (!isRecord(value) || value.sessionId !== sessionId) return null;
  if (typeof value.id !== "string" || !value.id.trim() || value.id.length > 512) return null;
  if (typeof value.kind !== "string" || !KINDS.has(value.kind as ChatProjectionKind)) return null;
  if (typeof value.content !== "string" || value.content.length > MAX_CONTENT_LENGTH) return null;
  const createdAt = typeof value.createdAt === "number" && Number.isFinite(value.createdAt) && value.createdAt >= 0
    ? value.createdAt : 0;
  const row: ChatLocalProjection = {
    id: value.id,
    sessionId,
    kind: value.kind as ChatProjectionKind,
    content: value.content,
    status: typeof value.status === "string" ? value.status.slice(0, 128) : value.kind,
    createdAt
  };
  const pluginCard = normalizePluginCard(value.pluginCard);
  if (pluginCard) row.pluginCard = pluginCard;
  if (row.kind === "plugin_card" && !row.pluginCard) return null;
  return row;
}

function normalizeRows(values: readonly unknown[], sessionId: string): ChatLocalProjection[] {
  const byId = new Map<string, ChatLocalProjection>();
  for (const value of values) {
    const row = normalizeProjection(value, sessionId);
    if (row) byId.set(row.id, row);
  }
  return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt);
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Chat projection transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Chat projection transaction aborted"));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Chat projection database request failed"));
  });
}

/** Origin-scoped browser persistence for reducer-owned system rows; no auth or credential data is stored. */
export class IndexedDbChatProjectionPersistence implements ChatProjectionPersistence {
  private database: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly databaseName = "hermes-web-chat-projections",
    private readonly storeName = "session-projections"
  ) {}

  async load(sessionId: string): Promise<readonly unknown[]> {
    validateSessionId(sessionId);
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readonly");
    const request = transaction.objectStore(this.storeName).get(sessionId);
    const [value] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    return Array.isArray(value) ? value : [];
  }

  async save(sessionId: string, rows: readonly ChatLocalProjection[]): Promise<void> {
    validateSessionId(sessionId);
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readwrite");
    transaction.objectStore(this.storeName).put(clone(rows), sessionId);
    await transactionDone(transaction);
  }

  async remove(sessionId: string): Promise<void> {
    validateSessionId(sessionId);
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readwrite");
    transaction.objectStore(this.storeName).delete(sessionId);
    await transactionDone(transaction);
  }

  async listSessionIds(): Promise<readonly string[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readonly");
    const request = transaction.objectStore(this.storeName).getAllKeys();
    const [keys] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    return keys.filter((key): key is string => typeof key === "string");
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
        reject(request.error ?? new Error("Could not open the chat projection database"));
      };
      request.onblocked = () => {
        this.database = null;
        reject(new Error("The chat projection database upgrade is blocked by another tab"));
      };
    });
    this.database = opening;
    return opening;
  }
}

/** Memory adapter for unit tests and contexts without IndexedDB; not reload-safe. */
export class MemoryChatProjectionPersistence implements ChatProjectionPersistence {
  private readonly sessions = new Map<string, ChatLocalProjection[]>();

  async load(sessionId: string): Promise<readonly unknown[]> {
    return clone(this.sessions.get(sessionId) ?? []);
  }

  async save(sessionId: string, rows: readonly ChatLocalProjection[]): Promise<void> {
    this.sessions.set(sessionId, clone([...rows]));
  }

  async remove(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  async listSessionIds(): Promise<readonly string[]> {
    return [...this.sessions.keys()];
  }
}

export class ChatLocalProjectionStore {
  private readonly writeQueues = new Map<string, Promise<void>>();

  constructor(private readonly persistence: ChatProjectionPersistence, readonly durable: boolean) {}

  async load(sessionId: string): Promise<ChatLocalProjection[]> {
    validateSessionId(sessionId);
    await this.writeQueues.get(sessionId)?.catch(() => undefined);
    return normalizeRows(await this.persistence.load(sessionId), sessionId);
  }

  async upsert(row: ChatLocalProjection): Promise<void> {
    validateSessionId(row.sessionId);
    const normalized = normalizeProjection(row, row.sessionId);
    if (!normalized) throw new TypeError("Invalid local chat projection");
    await this.enqueue(row.sessionId, async () => {
      const rows = normalizeRows(await this.persistence.load(row.sessionId), row.sessionId);
      const next = normalizeRows([...rows.filter((item) => item.id !== normalized.id), normalized], row.sessionId);
      await this.persistence.save(row.sessionId, next);
    });
  }

  async removeSession(sessionId: string): Promise<void> {
    validateSessionId(sessionId);
    await this.enqueue(sessionId, () => this.persistence.remove(sessionId));
  }

  async prune(activeSessionIds: ReadonlySet<string>): Promise<void> {
    for (const sessionId of await this.persistence.listSessionIds()) {
      if (!activeSessionIds.has(sessionId)) await this.removeSession(sessionId);
    }
  }

  async close(): Promise<void> {
    await Promise.all([...this.writeQueues.values()].map((pending) => pending.catch(() => undefined)));
    if (this.persistence instanceof IndexedDbChatProjectionPersistence) this.persistence.close();
  }

  private enqueue(sessionId: string, operation: () => Promise<void>): Promise<void> {
    const previous = this.writeQueues.get(sessionId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(operation);
    this.writeQueues.set(sessionId, next);
    return next.finally(() => {
      if (this.writeQueues.get(sessionId) === next) this.writeQueues.delete(sessionId);
    });
  }
}

export function createBrowserChatLocalProjectionStore(): ChatLocalProjectionStore {
  if (typeof indexedDB === "undefined") {
    return new ChatLocalProjectionStore(new MemoryChatProjectionPersistence(), false);
  }
  return new ChatLocalProjectionStore(new IndexedDbChatProjectionPersistence(), true);
}
