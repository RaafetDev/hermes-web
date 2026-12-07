export type BusySendMode = "CORRECT" | "QUEUE" | "GUIDE" | "INTERRUPT";
export type PendingSendState = "QUEUED" | "PARKED" | "SENDING" | "ACCEPTED" | "UNKNOWN" | "REJECTED";

export interface PendingSendAttachment {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  gatewayUrl?: string | null;
  source?: "LOCAL" | "GATEWAY";
  contentOffset?: number | null;
  sendOriginal?: boolean;
}

/** Durable local receipt; an RPC ACK is not delivery until REST proves the exact user row. */
export interface PendingSend {
  id: string;
  scope: string;
  sessionId: string;
  text: string;
  attachments: PendingSendAttachment[];
  mode: BusySendMode;
  state: PendingSendState;
  createdAt: number;
  attempts: number;
  requiresAttachmentRecovery: boolean;
  userRowId: number | null;
  requiresExactReconciliation: boolean;
  userOrderingReleased: boolean;
  refusalReason: string | null;
}

export interface PendingSendPersistence {
  load(): Promise<readonly unknown[]>;
  save(rows: readonly PendingSend[]): Promise<void>;
}

const BUSY_MODES = new Set<BusySendMode>(["CORRECT", "QUEUE", "GUIDE", "INTERRUPT"]);
const STATES = new Set<PendingSendState>(["QUEUED", "PARKED", "SENDING", "ACCEPTED", "UNKNOWN", "REJECTED"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clone<T>(value: T): T {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError("Pending-send data must be JSON serializable");
  return JSON.parse(serialized) as T;
}

function normalizePendingSend(value: unknown): PendingSend | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.scope !== "string" ||
    typeof value.sessionId !== "string" ||
    typeof value.text !== "string" ||
    typeof value.mode !== "string" ||
    !BUSY_MODES.has(value.mode as BusySendMode)
  ) return null;

  const state = typeof value.state === "string" && STATES.has(value.state as PendingSendState)
    ? value.state as PendingSendState
    : "UNKNOWN";
  const attachments = Array.isArray(value.attachments)
    ? value.attachments.filter((item): item is PendingSendAttachment =>
        isRecord(item) && typeof item.uri === "string" &&
        typeof item.name === "string" && typeof item.mimeType === "string" &&
        typeof item.size === "number"
      ).map((item) => ({ ...item }))
    : [];

  return {
    id: value.id,
    scope: value.scope,
    sessionId: value.sessionId,
    text: value.text,
    attachments,
    mode: value.mode as BusySendMode,
    state,
    createdAt: typeof value.createdAt === "number" ? value.createdAt : 0,
    attempts: typeof value.attempts === "number" && Number.isSafeInteger(value.attempts) && value.attempts >= 0 ? value.attempts : 0,
    requiresAttachmentRecovery: value.requiresAttachmentRecovery === true,
    userRowId: typeof value.userRowId === "number" && Number.isSafeInteger(value.userRowId) && value.userRowId > 0 ? value.userRowId : null,
    requiresExactReconciliation: value.requiresExactReconciliation === true,
    userOrderingReleased: value.userOrderingReleased === true,
    refusalReason: typeof value.refusalReason === "string" ? value.refusalReason : null
  };
}

function quarantineLegacyAttachments(row: PendingSend): PendingSend {
  if (row.attachments.some((attachment) => !attachment.uri.toLowerCase().startsWith("file:"))) {
    return { ...row, state: "REJECTED", requiresAttachmentRecovery: true };
  }
  return row;
}

function normalizeRows(rows: readonly unknown[]): PendingSend[] {
  return rows.flatMap((value) => {
    const row = normalizePendingSend(value);
    if (!row) return [];
    const quarantined = quarantineLegacyAttachments(row);
    if (quarantined.state === "SENDING") {
      return [{ ...quarantined, state: "UNKNOWN" as const }];
    }
    if (quarantined.state === "ACCEPTED") {
      return [{ ...quarantined, requiresExactReconciliation: true }];
    }
    return [quarantined];
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

/** Origin-scoped IndexedDB persistence; no authentication credentials are stored here. */
export class IndexedDbPendingSendPersistence implements PendingSendPersistence {
  private database: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly databaseName = "hermes-web",
    private readonly storeName = "chat-send-outbox"
  ) {}

  async load(): Promise<readonly unknown[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readonly");
    const request = transaction.objectStore(this.storeName).get("rows");
    const [value] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    return Array.isArray(value) ? value : [];
  }

  async save(rows: readonly PendingSend[]): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(this.storeName, "readwrite");
    transaction.objectStore(this.storeName).put(clone(rows), "rows");
    await transactionDone(transaction);
  }

  close(): void {
    const pendingDatabase = this.database;
    this.database = null;
    if (pendingDatabase) {
      void pendingDatabase.then((database) => database.close()).catch(() => undefined);
    }
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (this.database) return this.database;
    if (typeof indexedDB === "undefined") {
      return Promise.reject(new Error("IndexedDB is unavailable in this browser context"));
    }

    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(this.storeName)) {
          database.createObjectStore(this.storeName);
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
        reject(request.error ?? new Error("Could not open the chat outbox database"));
      };
      request.onblocked = () => {
        this.database = null;
        reject(new Error("The chat outbox database upgrade is blocked by another tab"));
      };
    });
    this.database = opening;
    return opening;
  }
}

/** Test adapter and non-browser fallback. */
export class MemoryPendingSendPersistence implements PendingSendPersistence {
  private rows: PendingSend[];

  constructor(initial: readonly PendingSend[] = []) {
    this.rows = clone([...initial]);
  }

  async load(): Promise<readonly unknown[]> {
    return clone(this.rows);
  }

  async save(rows: readonly PendingSend[]): Promise<void> {
    this.rows = clone([...rows]);
  }
}

export class ChatSendStore {
  private rows: PendingSend[] = [];
  private initialized = false;

  constructor(private readonly persistence: PendingSendPersistence) {}

  async initialize(): Promise<void> {
    if (this.initialized) return;
    const loaded = normalizeRows(await this.persistence.load());
    await this.replace(loaded);
    this.initialized = true;
  }

  all(): PendingSend[] {
    this.assertInitialized();
    return clone(this.rows);
  }

  async put(row: PendingSend): Promise<void> {
    this.assertInitialized();
    const safeRow = quarantineLegacyAttachments(clone(row));
    await this.replace([...this.rows.filter((item) => item.id !== row.id), safeRow]);
  }

  async remove(id: string): Promise<void> {
    this.assertInitialized();
    await this.replace(this.rows.filter((row) => row.id !== id));
  }

  async update(id: string, transform: (row: PendingSend) => PendingSend): Promise<void> {
    this.assertInitialized();
    await this.replace(this.rows.map((row) => row.id === id ? clone(transform(clone(row))) : row));
  }

  /** Compare the complete captured receipt; stale UI snapshots cannot dismiss changed sends. */
  async dismissReleasedUnknown(snapshot: PendingSend): Promise<boolean> {
    this.assertInitialized();
    if (snapshot.state !== "UNKNOWN" || !snapshot.userOrderingReleased) return false;
    const current = this.rows.find((row) => row.id === snapshot.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(snapshot)) return false;
    await this.replace(this.rows.filter((row) => row.id !== snapshot.id));
    return true;
  }

  async promote(id: string): Promise<void> {
    this.assertInitialized();
    const row = this.rows.find((item) => item.id === id);
    if (!row) return;
    await this.replace([
      { ...row, state: "QUEUED", userOrderingReleased: false },
      ...this.rows.filter((item) => item.id !== id)
    ]);
  }

  async park(scope: string, sessionId: string): Promise<void> {
    this.assertInitialized();
    await this.replace(this.rows.map((row) =>
      row.scope === scope && row.sessionId === sessionId && row.state === "QUEUED"
        ? { ...row, state: "PARKED" }
        : row
    ));
  }

  private async replace(next: PendingSend[]): Promise<void> {
    const snapshot = clone(next);
    await this.persistence.save(snapshot);
    this.rows = snapshot;
  }

  private assertInitialized(): void {
    if (!this.initialized) throw new Error("ChatSendStore.initialize() must complete before use");
  }
}

export interface ChatMessageIdentity {
  id: string;
  role: string;
  canonicalRestId?: string | null;
  serverRowId?: number | null;
  submissionId?: string | null;
}

const CONFIRMABLE_STATES = new Set<PendingSendState>(["SENDING", "ACCEPTED", "UNKNOWN"]);

export function pendingSendIdsConfirmedByRowIds(
  pageRowIds: ReadonlySet<number>,
  pending: readonly PendingSend[]
): Set<string> {
  return new Set(pending
    .filter((row) => CONFIRMABLE_STATES.has(row.state) && row.userRowId !== null && pageRowIds.has(row.userRowId))
    .map((row) => row.id));
}

export function pendingSendIdsConfirmedBySubmissionIds(
  pageSubmissionIds: ReadonlySet<string>,
  pending: readonly PendingSend[]
): Set<string> {
  return new Set(pending
    .filter((row) => CONFIRMABLE_STATES.has(row.state) && pageSubmissionIds.has(row.id))
    .map((row) => row.id));
}

export function pendingSendIdsConfirmedByDurableAliases(
  confirmedAliases: readonly ChatMessageIdentity[],
  pending: readonly PendingSend[]
): Set<string> {
  const durableUsers = confirmedAliases.filter((message) =>
    (message.role === "USER" || message.role === "user") && message.canonicalRestId != null
  );
  const durableAliasIds = new Set(durableUsers.map((message) => message.id));
  const durableRowIds = new Set(durableUsers.flatMap((message) =>
    message.serverRowId == null ? [] : [message.serverRowId]
  ));
  const durableSubmissionIds = new Set(durableUsers.flatMap((message) =>
    message.submissionId == null ? [] : [message.submissionId]
  ));

  return new Set(pending.filter((row) => {
    if (!CONFIRMABLE_STATES.has(row.state)) return false;
    if (row.userRowId !== null) return durableRowIds.has(row.userRowId);
    if (durableSubmissionIds.has(row.id)) return true;
    return row.state !== "UNKNOWN" &&
      !row.requiresExactReconciliation &&
      durableAliasIds.has(row.id);
  }).map((row) => row.id));
}

export function canDemoteAcceptedReceipt(receipt: PendingSend): boolean {
  return receipt.userRowId === null;
}

export function needsRecovery(receipt: PendingSend): boolean {
  return receipt.state !== "SENDING" && receipt.state !== "ACCEPTED";
}

export function messagesWithoutUnconfirmedReceipts<T extends ChatMessageIdentity>(
  messages: readonly T[],
  pending: readonly PendingSend[]
): T[] {
  const recoveryIds = new Set(pending
    .filter((row) => row.state === "UNKNOWN" || row.state === "REJECTED")
    .map((row) => row.id));
  if (recoveryIds.size === 0) return [...messages];
  return messages.filter((message) =>
    !(recoveryIds.has(message.id) && message.canonicalRestId == null)
  );
}

export function refusalReasonOf(error: { data?: unknown }): string | null {
  if (!isRecord(error.data)) return null;
  return typeof error.data.reason === "string" ? error.data.reason : null;
}

export const SESSION_NOT_OWNED = "SESSION_NOT_OWNED";
export const SESSION_OWNER_UNCONFIRMED = "SESSION_OWNER_UNCONFIRMED";

export function createBrowserChatSendStore(): ChatSendStore {
  return new ChatSendStore(
    typeof indexedDB === "undefined"
      ? new MemoryPendingSendPersistence()
      : new IndexedDbPendingSendPersistence()
  );
}
