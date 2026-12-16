import type { SavedConnectionProfile } from "@hermes-web/shared/types";
import { ServerEndpoint } from "../network/serverEndpoint";

export const SAVED_CONNECTIONS_STORAGE_KEY = "hermes-saved-connections";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeSavedConnection(value: unknown): SavedConnectionProfile {
  if (!isRecord(value)) throw new TypeError("Connection profile must be an object.");
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const rawUrl = typeof value.baseUrl === "string" ? value.baseUrl.trim() : "";
  if (!id || id.length > 128) throw new TypeError("Connection profile ID is invalid.");
  if (!name || name.length > 80) throw new TypeError("Connection name must contain 1–80 characters.");
  const endpoint = ServerEndpoint.parseForBuild(rawUrl);
  return { id, name, baseUrl: endpoint.baseUrl.toString() };
}

export function parseSavedConnections(value: unknown): SavedConnectionProfile[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const profiles: SavedConnectionProfile[] = [];
  for (const item of value) {
    try {
      const profile = normalizeSavedConnection(item);
      if (seen.has(profile.id)) continue;
      seen.add(profile.id);
      profiles.push(profile);
    } catch {
      // Ignore malformed legacy browser entries; never trust a persisted URL.
    }
  }
  return profiles;
}

function browserStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
}

export function loadSavedConnections(storage = browserStorage()): SavedConnectionProfile[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SAVED_CONNECTIONS_STORAGE_KEY);
    return raw ? parseSavedConnections(JSON.parse(raw) as unknown) : [];
  } catch {
    return [];
  }
}

export function persistSavedConnections(
  profiles: readonly SavedConnectionProfile[],
  storage = browserStorage()
): boolean {
  if (!storage) return false;
  try {
    const safe = parseSavedConnections(profiles);
    storage.setItem(SAVED_CONNECTIONS_STORAGE_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function upsertSavedConnection(
  profiles: readonly SavedConnectionProfile[],
  profile: SavedConnectionProfile
): SavedConnectionProfile[] {
  const normalized = normalizeSavedConnection(profile);
  const index = profiles.findIndex(item => item.id === normalized.id);
  if (index < 0) return [...profiles, normalized];
  return profiles.map((item, itemIndex) => itemIndex === index ? normalized : item);
}

export function removeSavedConnection(
  profiles: readonly SavedConnectionProfile[],
  id: string
): SavedConnectionProfile[] {
  return profiles.filter(profile => profile.id !== id);
}
