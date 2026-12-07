import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  EmptySessionsCountResponse,
  LatestDescendantResponse,
  SessionDetailResponse,
  SessionInfo,
  SessionListResponse,
  SessionMessagesAroundResponse,
  SessionMessagesResponse,
  SessionMutationSnapshot,
  SessionRenameRequest,
  SessionSearchResponse,
  SessionStatsResponse,
  SessionTimelineResponse
} from "@hermes-web/shared/types/sessions";

export interface SessionServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

export interface SessionListQuery {
  limit?: number;
  offset?: number;
  order?: string;
  source?: string | null;
  excludeSources?: string | null;
  archived?: "exclude" | "include" | "only" | null;
}

export interface SessionSearchQuery {
  profile?: string | null;
  source?: string | null;
  excludeSources?: string | null;
  limit?: number;
  offset?: number;
}

export interface SessionMessagesQuery {
  limit?: number | null;
  offset?: number;
  order?: string | null;
  includeCompacted?: boolean | null;
  profile?: string | null;
}

export interface SessionTimelineQuery {
  profile?: string | null;
  limit?: number;
  afterRowId?: number;
}

export interface SessionMessagesAroundQuery {
  profile?: string | null;
  limit?: number;
}

export type SessionPatch = Pick<SessionRenameRequest, "title" | "pinned" | "hidden" | "archived" | "unread">;

function withQuery(path: string, values: Record<string, string | number | boolean | null | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) query.set(key, String(value));
  }
  const encoded = query.toString();
  return encoded ? `${path}?${encoded}` : path;
}

/**
 * Upstream marks session IDs as Retrofit @Path(encoded=true): slashes are
 * significant and must remain path separators. The documented ID contract
 * forbids query/fragment delimiters and spaces; dot segments are also rejected
 * here because URL() would normalize them before the request is sent.
 */
export function assertSessionId(sessionId: string): string {
  if (!sessionId || /[?#\s\\]/.test(sessionId) || sessionId.split("/").some((part) => part === "." || part === "..")) {
    throw new TypeError("Invalid Hermes session ID");
  }
  return sessionId;
}

function parseMutationCounter(value: unknown, field: string, required = true): number | undefined {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    if (!required && (value === null || value === undefined)) return undefined;
    throw new Error(`The dashboard did not return a valid ${field} mutation counter; refusing an unfenced write.`);
  }
  return parsed;
}

function createRequestId(): string {
  if (typeof crypto === "undefined" || typeof crypto.randomUUID !== "function") {
    throw new Error("Secure random request IDs require Web Crypto");
  }
  return crypto.randomUUID();
}

export class HermesSessionService {
  private readonly client: HermesHttpClient;

  constructor(options: SessionServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getSessions(query: SessionListQuery = {}): Promise<SessionListResponse> {
    return this.client.request(withQuery("api/sessions", {
      limit: query.limit ?? 20,
      offset: query.offset ?? 0,
      order: query.order ?? "recent",
      source: query.source,
      exclude_sources: query.excludeSources,
      archived: query.archived
    }));
  }

  searchSessions(q: string, query: SessionSearchQuery = {}): Promise<SessionSearchResponse> {
    if (!q.trim()) throw new TypeError("Session search query is required");
    return this.client.request(withQuery("api/sessions/search", {
      q,
      profile: query.profile,
      source: query.source,
      exclude_sources: query.excludeSources,
      limit: query.limit ?? 20,
      offset: query.offset ?? 0
    }));
  }

  getSessionMessages(sessionId: string, query: SessionMessagesQuery = {}): Promise<SessionMessagesResponse> {
    const id = assertSessionId(sessionId);
    return this.client.request(withQuery(`api/sessions/${id}/messages`, {
      limit: query.limit,
      offset: query.offset ?? 0,
      order: query.order,
      include_compacted: query.includeCompacted ?? true,
      profile: query.profile
    }));
  }

  getSessionTimeline(sessionId: string, query: SessionTimelineQuery = {}): Promise<SessionTimelineResponse> {
    const id = assertSessionId(sessionId);
    return this.client.request(withQuery(`api/sessions/${id}/timeline`, {
      profile: query.profile,
      limit: query.limit ?? 500,
      after_row_id: query.afterRowId ?? 0
    }));
  }

  getSessionMessagesAround(
    sessionId: string,
    rowId: number,
    query: SessionMessagesAroundQuery = {}
  ): Promise<SessionMessagesAroundResponse> {
    if (!Number.isInteger(rowId) || rowId < 0) throw new TypeError("rowId must be a non-negative integer");
    const id = assertSessionId(sessionId);
    return this.client.request(withQuery(`api/sessions/${id}/messages/around`, {
      row_id: rowId,
      profile: query.profile,
      limit: query.limit ?? 120
    }));
  }

  getSessionStats(): Promise<SessionStatsResponse> {
    return this.client.request("api/sessions/stats");
  }

  getSessionDetail(sessionId: string, profile?: string | null): Promise<SessionDetailResponse> {
    return this.client.request(withQuery(`api/sessions/${assertSessionId(sessionId)}`, { profile }));
  }

  getSessionInfo(sessionId: string, profile?: string | null): Promise<SessionInfo> {
    return this.client.request(withQuery(`api/sessions/${assertSessionId(sessionId)}`, { profile }));
  }

  getSessionMutationSnapshot(sessionId: string): Promise<SessionMutationSnapshot> {
    return this.client.request(`api/sessions/${assertSessionId(sessionId)}/mutation-snapshot`);
  }

  getLatestDescendant(sessionId: string): Promise<LatestDescendantResponse> {
    return this.client.request(`api/sessions/${assertSessionId(sessionId)}/latest-descendant`);
  }

  getEmptySessionCount(): Promise<EmptySessionsCountResponse> {
    return this.client.request("api/sessions/empty/count");
  }

  async patchSession(
    sessionId: string,
    changes: SessionPatch,
    profile?: string | null
  ): Promise<void> {
    const id = assertSessionId(sessionId);
    if (!Object.values(changes).some((value) => value !== undefined)) {
      throw new TypeError("At least one session field must be changed");
    }
    const snapshot = await this.getSessionMutationSnapshot(id);
    if (!snapshot.exists) throw new Error("Session no longer exists; refusing to patch it");

    const body: SessionRenameRequest = {
      ...changes,
      request_id: createRequestId(),
      expected_revision: parseMutationCounter(snapshot.runtime_revision, "revision"),
      ...(parseMutationCounter(snapshot.runtime_generation, "generation", false) === undefined ? {} : { expected_generation: parseMutationCounter(snapshot.runtime_generation, "generation", false) }),
      ...(profile === undefined ? {} : { profile })
    };
    await this.client.request<void>(`api/sessions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  renameSession(sessionId: string, title: string, profile?: string | null): Promise<void> {
    return this.patchSession(sessionId, { title }, profile);
  }

  setSessionPinned(sessionId: string, pinned: boolean, profile?: string | null): Promise<void> {
    return this.patchSession(sessionId, { pinned }, profile);
  }

  setSessionRead(sessionId: string, unread: boolean, profile?: string | null): Promise<void> {
    return this.patchSession(sessionId, { unread }, profile);
  }

  setSessionArchived(sessionId: string, archived: boolean, profile?: string | null): Promise<void> {
    return this.patchSession(sessionId, { archived }, profile);
  }

  async deleteSession(sessionId: string): Promise<void> {
    const id = assertSessionId(sessionId);
    const snapshot = await this.getSessionMutationSnapshot(id);
    if (!snapshot.exists) throw new Error("Session no longer exists; refusing to delete it");

    const path = withQuery(`api/sessions/${id}`, {
      request_id: createRequestId(),
      expected_revision: parseMutationCounter(snapshot.runtime_revision, "revision"),
      expected_generation: parseMutationCounter(snapshot.runtime_generation, "generation", false)
    });
    await this.client.request<void>(path, { method: "DELETE" });
  }
}
