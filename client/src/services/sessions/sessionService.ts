import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { ServerEndpoint } from "../network/serverEndpoint";
import { classifyChatAttachment, normalizeGatewayMediaPath } from "../../features/chat/messageAttachments";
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

export interface StagedChatAttachment {
  path: string;
  cleanupPath: string | null;
  mimeType?: string;
}

/** Keep an uploaded name to one safe managed-files path segment. */
export function sanitizeChatAttachmentName(name: string): string {
  const value = name.split(/[\\/]/).pop()?.replace(/[\x00-\x1f]/g, "_").trim() ?? "";
  return !value || value === "." || value === ".." ? "attachment" : value;
}

async function fileDataUrl(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return `data:${file.type || "application/octet-stream"};base64,${btoa(binary)}`;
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
  private readonly endpoint: ServerEndpoint;
  private readonly authentication: RestAuthentication;
  private readonly profile: string | null;

  constructor(options: SessionServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.endpoint = options.endpoint;
    this.authentication = options.authentication;
    this.profile = options.profile?.trim() || null;
  }

  /** Build the same authenticated gateway media URL as Android GatewayFileClient.
   * Audio/video use the seekable stream route; other files use the download route.
   * Token mode follows the upstream query-token contract because browser media elements
   * cannot attach the REST Authorization header. Cookie-gated mode never puts a token in the URL.
   */
  buildChatAttachmentUrl(path: string, mimeType?: string | null, profile: string | null = this.profile): string | null {
    const normalized = normalizeGatewayMediaPath(path);
    if (!normalized) return null;
    const media = classifyChatAttachment(normalized, mimeType);
    const streamed = media.kind === "audio" || media.kind === "video";
    const url = this.endpoint.resolve(streamed ? "api/files/stream" : "api/files/download");
    url.searchParams.set("path", normalized);
    if (this.authentication.mode === "token" && this.authentication.accessToken) {
      url.searchParams.set("token", this.authentication.accessToken);
    }
    if (streamed && profile?.trim()) url.searchParams.set("profile", profile.trim());
    return url.toString();
  }

  /** Upload using the same gateway routes as Android's ChatAttachmentStager. */
  async stageChatAttachment(file: File, profile?: string | null): Promise<StagedChatAttachment> {
    if (file.type.toLowerCase().startsWith("image/")) {
      const dataUrl = await fileDataUrl(file);
      const response = await this.client.request<{ ok?: boolean; path?: string; mime_type?: string | null }>(
        withQuery("api/chat/image-upload", { profile: profile ?? this.profile }),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data_url: dataUrl, filename: file.name })
        }
      );
      if (response.ok === false || typeof response.path !== "string" || !response.path.trim()) {
        throw new Error("Gateway did not return a usable image attachment path");
      }
      return { path: response.path, cleanupPath: null, mimeType: response.mime_type ?? file.type };
    }

    const listing = await this.client.request<{ path?: string; locked_root?: string | null }>("api/files");
    const root = (listing.locked_root || listing.path || "").trim().replace(/[\\/]+$/, "");
    if (!root) throw new Error("Gateway managed-files root is unavailable");
    if (typeof crypto === "undefined" || typeof crypto.randomUUID !== "function") {
      throw new Error("Secure upload IDs require Web Crypto");
    }

    const directory = `${root}/.hermes-mobile-uploads/${crypto.randomUUID()}`;
    const filename = sanitizeChatAttachmentName(file.name);
    const target = `${directory}/${filename}`;
    const form = new FormData();
    form.append("path", target);
    form.append("overwrite", "false");
    form.append("file", file, filename);
    const response = await this.client.request<{ path?: string | null; entry?: { path?: string | null } | null }>(
      "api/files/upload-stream",
      { method: "POST", body: form }
    );
    return { path: response.entry?.path || response.path || target, cleanupPath: directory };
  }

  /** Best-effort removal of a temporary managed-files staging directory. */
  deleteStagedChatAttachment(path: string): Promise<unknown> {
    return this.client.request("api/files", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, recursive: true })
    });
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
