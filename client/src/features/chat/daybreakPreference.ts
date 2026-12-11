export interface DaybreakSnapshot {
  enabled: boolean;
  pending: boolean;
  error: string | null;
}

export type DaybreakConfigMethod = "config.get" | "config.set";
export type DaybreakRpc = (method: DaybreakConfigMethod, params: Record<string, unknown>) => Promise<unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Mirrors the Android config.get/config.set value parser. Unknown values remain unknown. */
export function parseDaybreakConfigValue(raw: unknown): boolean | null {
  if (!isRecord(raw)) return null;
  const value = raw.value;
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return null;
  switch (value.trim().toLowerCase()) {
    case "true":
    case "1":
    case "on":
    case "yes":
      return true;
    case "false":
    case "0":
    case "off":
    case "no":
      return false;
    default:
      return null;
  }
}

export function isDaybreakListed(providers: readonly {
  capabilities: Record<string, { daybreak?: boolean | null }> | null;
}[]): boolean {
  return providers.some(provider => Object.values(provider.capabilities ?? {}).some(capability => capability.daybreak === true));
}

/**
 * Profile-scoped Daybreak config lifecycle. Reads never override newer writes;
 * writes are serialized in click order and fenced across scope changes.
 */
export class DaybreakPreferenceController {
  private snapshotValue: DaybreakSnapshot = { enabled: false, pending: false, error: null };
  private confirmedValue = false;
  private readSequence = 0;
  private writeSequence = 0;
  private generation = 0;
  private pendingWrites = 0;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly sendRpc: DaybreakRpc,
    private readonly currentScope: () => string,
    private readonly onChange: (snapshot: DaybreakSnapshot) => void = () => undefined
  ) {}

  get snapshot(): DaybreakSnapshot {
    return { ...this.snapshotValue };
  }

  reset(): void {
    this.generation += 1;
    this.readSequence += 1;
    this.writeSequence += 1;
    this.pendingWrites = 0;
    this.confirmedValue = false;
    this.writeQueue = Promise.resolve();
    this.publish({ enabled: false, pending: false, error: null });
  }

  async sync(eligible: boolean): Promise<void> {
    if (!eligible) return;
    const scope = this.currentScope();
    const generation = this.generation;
    const readSequence = ++this.readSequence;
    const writesAtStart = this.writeSequence;
    let value: boolean | null = null;
    try {
      value = parseDaybreakConfigValue(await this.sendRpc("config.get", { key: "daybreak" }));
    } catch {
      return;
    }
    if (value === null || generation !== this.generation || scope !== this.currentScope() ||
      readSequence !== this.readSequence || writesAtStart !== this.writeSequence || this.pendingWrites > 0) return;
    this.confirmedValue = value;
    this.publish({ ...this.snapshotValue, enabled: value, error: null });
  }

  set(enabled: boolean, eligible: boolean): Promise<void> {
    if (!eligible) return Promise.resolve();
    const scope = this.currentScope();
    const generation = this.generation;
    const writeSequence = ++this.writeSequence;
    this.pendingWrites += 1;
    this.publish({ enabled, pending: true, error: null });

    const operation = async (): Promise<void> => {
      if (generation !== this.generation || scope !== this.currentScope()) return;
      const response = await this.sendRpc("config.set", { key: "daybreak", value: String(enabled) });
      const saved = parseDaybreakConfigValue(response);
      if (!isRecord(response) || response.key !== "daybreak" || saved === null) {
        throw new Error("Invalid daybreak config.set response");
      }
      if (generation !== this.generation || scope !== this.currentScope()) return;
      this.confirmedValue = saved;
      if (writeSequence === this.writeSequence) {
        this.publish({ enabled: saved, pending: this.pendingWrites > 0, error: null });
      }
    };

    const queued = this.writeQueue.catch(() => undefined).then(operation);
    this.writeQueue = queued;
    return queued.catch((cause: unknown) => {
      if (generation === this.generation && scope === this.currentScope() && writeSequence === this.writeSequence) {
        const message = cause instanceof Error ? cause.message : "Gateway rejected the Daybreak setting.";
        this.publish({
          enabled: this.confirmedValue,
          pending: this.pendingWrites > 0,
          error: "Could not change Daybreak: " + message
        });
      }
    }).finally(() => {
      if (generation !== this.generation) return;
      this.pendingWrites = Math.max(0, this.pendingWrites - 1);
      this.publish({ ...this.snapshotValue, pending: this.pendingWrites > 0 });
    });
  }

  private publish(snapshot: DaybreakSnapshot): void {
    this.snapshotValue = snapshot;
    this.onChange(this.snapshot);
  }
}
