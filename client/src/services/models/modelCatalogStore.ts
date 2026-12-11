import type { ModelOptionsResponse } from "@hermes-web/shared/types";

interface ActiveCatalogLoad {
  promise: Promise<ModelOptionsResponse>;
  resolve: (value: ModelOptionsResponse) => void;
  reject: (reason: unknown) => void;
  forced: boolean;
  generation: number;
}

/** Shared in-memory catalog cache for all views using one authenticated/profile-scoped model service. */
export class ModelCatalogStore {
  private cached: ModelOptionsResponse | null = null;
  private loadedAt = 0;
  private active: ActiveCatalogLoad | null = null;
  private generation = 0;

  constructor(
    private readonly load: (refresh: boolean) => Promise<ModelOptionsResponse>,
    private readonly clock: () => number = Date.now,
    private readonly ttlMs = 60_000
  ) {
    if (!Number.isFinite(ttlMs) || ttlMs < 0) throw new TypeError("Model catalog TTL must be a non-negative finite number");
  }

  ensureLoaded(forceRefresh = false): Promise<ModelOptionsResponse> {
    if (!forceRefresh && this.cached && this.clock() - this.loadedAt < this.ttlMs) {
      return Promise.resolve(this.cached);
    }

    if (this.active) {
      if (forceRefresh && !this.active.forced) {
        this.active.forced = true;
        this.startFetch(this.active, true);
      }
      return this.active.promise;
    }

    let resolve!: ActiveCatalogLoad["resolve"];
    let reject!: ActiveCatalogLoad["reject"];
    const promise = new Promise<ModelOptionsResponse>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const active: ActiveCatalogLoad = {
      promise,
      resolve,
      reject,
      forced: forceRefresh,
      generation: 0
    };
    this.active = active;
    this.startFetch(active, forceRefresh);
    return promise;
  }

  invalidate(): void {
    this.generation += 1;
    const active = this.active;
    this.active = null;
    this.cached = null;
    this.loadedAt = 0;
    active?.reject(new Error("Model catalog scope was invalidated"));
  }

  private startFetch(active: ActiveCatalogLoad, refresh: boolean): void {
    const generation = ++this.generation;
    active.generation = generation;
    let request: Promise<ModelOptionsResponse>;
    try {
      request = this.load(refresh);
    } catch (error) {
      request = Promise.reject(error);
    }
    void request.then((result) => {
      if (this.active !== active || active.generation !== generation) return;
      this.cached = result;
      this.loadedAt = this.clock();
      this.active = null;
      active.resolve(result);
    }, (error: unknown) => {
      if (this.active !== active || active.generation !== generation) return;
      this.active = null;
      active.reject(error);
    });
  }
}
