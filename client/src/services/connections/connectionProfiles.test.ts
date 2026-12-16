import { describe, expect, it } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import {
  loadSavedConnections,
  normalizeSavedConnection,
  parseSavedConnections,
  persistSavedConnections,
  removeSavedConnection,
  SAVED_CONNECTIONS_STORAGE_KEY,
  upsertSavedConnection
} from "./connectionProfiles";

function storage(initial: string | null = null) {
  let value = initial;
  return {
    getItem: (key: string) => key === SAVED_CONNECTIONS_STORAGE_KEY ? value : null,
    setItem: (key: string, next: string) => { if (key === SAVED_CONNECTIONS_STORAGE_KEY) value = next; },
    read: () => value
  };
}

describe("saved dashboard connections", () => {
  it("normalizes URLs and never accepts embedded credentials or query parameters", () => {
    expect(normalizeSavedConnection({ id: "a", name: "Home", baseUrl: "https://dashboard.test" })).toEqual({
      id: "a", name: "Home", baseUrl: "https://dashboard.test/"
    });
    expect(() => normalizeSavedConnection({ id: "a", name: "Bad", baseUrl: "https://user:pass@host/" })).toThrow();
    expect(() => normalizeSavedConnection({ id: "a", name: "Bad", baseUrl: "https://host/?token=x" })).toThrow();
    expect(normalizeSavedConnection({ id: "a", name: "Trusted LAN", baseUrl: "http://host/" }).baseUrl).toBe("http://host/");
    expect(ServerEndpoint.parseForBuild("http://host/").securityWarning).toBeTruthy();
  });

  it("keeps trusted development HTTP URLs but marks them through the endpoint policy", () => {
    expect(normalizeSavedConnection({ id: "lan", name: "LAN", baseUrl: "http://192.168.1.20:9119/" }).baseUrl)
      .toBe("http://192.168.1.20:9119/");
  });

  it("drops malformed and duplicate persisted records", () => {
    expect(parseSavedConnections([
      { id: "one", name: "One", baseUrl: "https://one.test" },
      { id: "one", name: "Duplicate", baseUrl: "https://two.test" },
      { id: "bad", name: "Bad", baseUrl: "https://user:pass@host/" },
      null
    ])).toEqual([{ id: "one", name: "One", baseUrl: "https://one.test/" }]);
  });

  it("loads and persists only endpoint metadata", () => {
    const store = storage(JSON.stringify([{ id: "one", name: "One", baseUrl: "https://one.test" }]));
    expect(loadSavedConnections(store)).toEqual([{ id: "one", name: "One", baseUrl: "https://one.test/" }]);
    expect(persistSavedConnections([{ id: "two", name: "Two", baseUrl: "https://two.test" }], store)).toBe(true);
    expect(JSON.parse(store.read() ?? "[]")).toEqual([{ id: "two", name: "Two", baseUrl: "https://two.test/" }]);
    expect(store.read()).not.toContain("token");
  });

  it("upserts by ID and removes without mutating the original list", () => {
    const original = [{ id: "one", name: "One", baseUrl: "https://one.test/" }];
    expect(upsertSavedConnection(original, { id: "one", name: "Renamed", baseUrl: "https://one.test" }))
      .toEqual([{ id: "one", name: "Renamed", baseUrl: "https://one.test/" }]);
    expect(removeSavedConnection(original, "one")).toEqual([]);
    expect(original).toHaveLength(1);
  });
});
