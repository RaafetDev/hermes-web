export interface LogResponse {
  lines?: string[] | null;
  logs?: string[] | null;
}

export function normalizeLogResponse(value: unknown): LogResponse {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  return {
    lines: Array.isArray(raw.lines) ? raw.lines.filter((line): line is string => typeof line === "string") : null,
    logs: Array.isArray(raw.logs) ? raw.logs.filter((line): line is string => typeof line === "string") : null
  };
}

export function logResponseLines(response: LogResponse): string[] {
  return response.lines ?? response.logs ?? [];
}
