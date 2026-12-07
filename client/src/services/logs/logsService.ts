import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import { logResponseLines, normalizeLogResponse, type LogResponse } from "@hermes-web/shared/types";

export interface LogsFilters {
  file: string;
  lines: number;
  level: string;
  component: string;
}

export interface LogsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

const responseCache = new WeakMap<HermesLogsService, Map<string, string[]>>();

export function logsCacheKey(filters: LogsFilters): string {
  return [filters.file, filters.level, filters.component, filters.lines].join(":");
}

export function getCachedLogs(service: HermesLogsService, filters: LogsFilters): string[] | null {
  return responseCache.get(service)?.get(logsCacheKey(filters)) ?? null;
}

export function setCachedLogs(service: HermesLogsService, filters: LogsFilters, logs: string[]): void {
  const cache = responseCache.get(service) ?? new Map<string, string[]>();
  cache.set(logsCacheKey(filters), logs);
  responseCache.set(service, cache);
}

export class HermesLogsService {
  private readonly client: HermesHttpClient;

  constructor(options: LogsServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  async getLogs(filters: LogsFilters): Promise<string[]> {
    const query = new URLSearchParams({
      file: filters.file,
      lines: String(filters.lines),
      level: filters.level,
      component: filters.component
    });
    const response = await this.client.request<unknown>("api/logs?" + query.toString());
    return logResponseLines(normalizeLogResponse(response));
  }
}
