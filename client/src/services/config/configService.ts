import type {
  ConfigJsonValue,
  ConfigSchemaResponse,
  ConfigSnapshot,
  RawConfigResponse
} from "@hermes-web/shared/types";
import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";

export interface HermesConfigServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, ConfigJsonValue> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function flattenConfig(nested: Record<string, ConfigJsonValue>): Record<string, ConfigJsonValue> {
  const flat: Record<string, ConfigJsonValue> = {};
  const visit = (prefix: string, value: ConfigJsonValue): void => {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [key, child] of Object.entries(value)) visit(prefix ? `${prefix}.${key}` : key, child);
      return;
    }
    flat[prefix] = value;
  };
  for (const [key, value] of Object.entries(nested)) visit(key, value);
  return flat;
}

export function collectUncoveredConfigPaths(
  values: Record<string, ConfigJsonValue>,
  schemaKeys: ReadonlySet<string>
): string[] {
  return Object.keys(values).filter(path =>
    ![...schemaKeys].some(key => path === key || path.startsWith(`${key}.`))
  ).sort();
}

export function buildConfigChangeset(
  changes: Readonly<Record<string, ConfigJsonValue>>
): Record<string, ConfigJsonValue> {
  const root: Record<string, ConfigJsonValue> = {};
  for (const [dotPath, value] of Object.entries(changes)) {
    const parts = dotPath.split(".");
    if (parts.some(part => !part)) throw new TypeError(`Invalid configuration path: ${dotPath}`);
    let current = root;
    for (const part of parts.slice(0, -1)) {
      const existing = current[part];
      if (existing === null || typeof existing !== "object" || Array.isArray(existing)) current[part] = {};
      current = current[part] as Record<string, ConfigJsonValue>;
    }
    current[parts[parts.length - 1]!] = value;
  }
  return root;
}

export function configValueText(value: ConfigJsonValue | undefined): string {
  if (value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

export class HermesConfigService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesConfigServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  async getSnapshot(): Promise<ConfigSnapshot> {
    const [configResult, schemaResult, defaultsResult] = await Promise.allSettled([
      this.client.request<Record<string, ConfigJsonValue>>("api/config"),
      this.client.request<ConfigSchemaResponse>("api/config/schema"),
      this.client.request<Record<string, ConfigJsonValue>>("api/config/defaults")
    ]);
    if (configResult.status === "rejected") throw configResult.reason;
    if (!isRecord(configResult.value)) throw new TypeError("Hermes returned an invalid configuration object.");
    const candidate = schemaResult.status === "fulfilled" ? schemaResult.value as unknown : null;
    const schema = isRecord(candidate) && isRecord(candidate.fields) && Array.isArray(candidate.category_order)
      ? candidate as unknown as ConfigSchemaResponse
      : null;
    const defaults = defaultsResult.status === "fulfilled" && isRecord(defaultsResult.value)
      ? flattenConfig(defaultsResult.value)
      : null;
    const rawValues = flattenConfig(configResult.value);
    return {
      values: rawValues,
      schema,
      defaults,
      path: null
    };
  }

  getRawConfig(): Promise<RawConfigResponse> {
    return this.client.request<RawConfigResponse>("api/config/raw");
  }

  updateConfig(changes: Readonly<Record<string, ConfigJsonValue>>): Promise<void> {
    if (Object.keys(changes).length === 0) return Promise.resolve();
    return this.client.request("api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: buildConfigChangeset(changes) })
    });
  }

  updateRawConfig(yamlText: string): Promise<void> {
    return this.client.request("api/config/raw", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yaml_text: yamlText })
    });
  }
}
