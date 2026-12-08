export interface McpOAuthService {
  startOAuth(name: string, signal?: AbortSignal): Promise<{ flowId: string; serverName: string; authorizationUrl?: string | null; status: string; error?: string | null }>;
  getOAuthFlow(flowId: string): Promise<{ flowId: string; serverName: string; authorizationUrl?: string | null; status: string; error?: string | null }>;
  cancelOAuthFlow(flowId: string): Promise<{ ok?: boolean }>;
}

export interface McpOAuthSession {
  readonly generation: number;
  readonly service: McpOAuthService;
  readonly scopeKey: unknown;
  readonly abortController: AbortController;
  readonly flowId: Promise<string | null>;
  resolveFlowId(value: string | null): void;
  terminal: boolean;
}

export interface McpOAuthSessionStart {
  session: McpOAuthSession;
  previousCleanup: Promise<boolean>;
}

/**
 * Owns one OAuth flow at a time and retains failed cancellation attempts.
 * The service and scope key are captured when a flow starts, so a later profile
 * or connection change can never cancel an old flow through a new connection.
 */
export class McpOAuthCoordinator {
  private generation = 0;
  private current: McpOAuthSession | null = null;
  private failedCleanup: McpOAuthSession | null = null;
  private cleanupTail: Promise<boolean> | null = null;

  constructor(private readonly onCleanupFailure?: (error: unknown) => void) {}

  begin(service: McpOAuthService, scopeKey: unknown): McpOAuthSessionStart {
    const previousCleanup = this.cancel();
    let resolve!: (value: string | null) => void;
    const flowId = new Promise<string | null>(done => { resolve = done; });
    const session: McpOAuthSession = {
      generation: this.generation,
      service,
      scopeKey,
      abortController: new AbortController(),
      flowId,
      resolveFlowId: resolve,
      terminal: false
    };
    this.current = session;
    return { session, previousCleanup };
  }

  owns(session: McpOAuthSession, currentScopeKey: unknown): boolean {
    return this.current === session &&
      session.generation === this.generation &&
      session.scopeKey === currentScopeKey;
  }

  markTerminal(session: McpOAuthSession): void {
    session.terminal = true;
    if (this.current === session) this.current = null;
    if (this.failedCleanup === session) this.failedCleanup = null;
  }

  abandon(session: McpOAuthSession): void {
    if (this.current === session) {
      this.generation++;
      this.current = null;
    }
    session.abortController.abort();
    session.resolveFlowId(null);
  }

  cancel(): Promise<boolean> {
    const generation = ++this.generation;
    const session = this.current ?? this.failedCleanup;
    const previous = this.cleanupTail;
    this.current = null;

    if (!session || session.terminal) return previous ?? Promise.resolve(true);
    session.abortController.abort();

    const retryingFailedCleanup = this.failedCleanup === session;
    const cleanup = (async (): Promise<boolean> => {
      try {
        if (previous && await previous === false && !retryingFailedCleanup) return false;
        const flowId = await session.flowId;
        if (!flowId) return true;
        const result = await session.service.cancelOAuthFlow(flowId);
        const released = result?.ok === true;
        if (released) {
          if (this.failedCleanup === session) this.failedCleanup = null;
        } else {
          this.failedCleanup = session;
          if (generation === this.generation) this.onCleanupFailure?.(
            new Error("The gateway did not confirm OAuth cancellation.")
          );
        }
        return released;
      } catch (error) {
        this.failedCleanup = session;
        if (generation === this.generation) this.onCleanupFailure?.(error);
        return false;
      }
    })();

    this.cleanupTail = cleanup;
    return cleanup;
  }
}
