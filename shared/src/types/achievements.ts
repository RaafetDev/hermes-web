export interface Achievement {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  kind?: string | null;
  icon?: string | null;
  unlocked: boolean;
  discovered: boolean;
  state?: string | null;
  tier?: string | null;
  progress?: number | null;
  next_tier?: string | null;
  next_threshold?: number | null;
  progress_pct?: number | null;
  unlocked_at?: number | null;
  secret?: boolean | null;
  criteria?: string | null;
}

export interface RecentUnlock extends Achievement {}

export interface AchievementScanStatus {
  state: string;
  started_at?: number | null;
  finished_at?: number | null;
  last_error?: string | null;
  last_duration_ms?: number | null;
  run_count: number;
}

export interface AchievementScanMeta {
  status?: AchievementScanStatus | null;
}

export interface AchievementsResponse {
  achievements: Achievement[];
  unlocked_count: number;
  discovered_count: number;
  secret_count: number;
  total_count: number;
  is_stale: boolean;
  generated_at?: number | null;
  scan_meta?: AchievementScanMeta | null;
  error?: string | null;
}

function achievementRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function achievementArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function normalizeAchievementsResponse(value: unknown): AchievementsResponse {
  const raw = achievementRecord(value);
  const scanMeta = achievementRecord(raw.scan_meta);
  const status = achievementRecord(scanMeta.status);
  return {
    achievements: achievementArray(raw.achievements).map(item => ({
      id: "",
      name: "",
      unlocked: false,
      discovered: false,
      ...achievementRecord(item)
    }) as Achievement),
    unlocked_count: typeof raw.unlocked_count === "number" ? raw.unlocked_count : 0,
    discovered_count: typeof raw.discovered_count === "number" ? raw.discovered_count : 0,
    secret_count: typeof raw.secret_count === "number" ? raw.secret_count : 0,
    total_count: typeof raw.total_count === "number" ? raw.total_count : 0,
    is_stale: raw.is_stale === true,
    generated_at: typeof raw.generated_at === "number" ? raw.generated_at : null,
    scan_meta: raw.scan_meta == null ? null : {
      status: scanMeta.status == null ? null : {
        state: typeof status.state === "string" ? status.state : "idle",
        started_at: typeof status.started_at === "number" ? status.started_at : null,
        finished_at: typeof status.finished_at === "number" ? status.finished_at : null,
        last_error: typeof status.last_error === "string" ? status.last_error : null,
        last_duration_ms: typeof status.last_duration_ms === "number" ? status.last_duration_ms : null,
        run_count: typeof status.run_count === "number" ? status.run_count : 0
      }
    },
    error: typeof raw.error === "string" ? raw.error : null
  };
}

export function normalizeRecentUnlocks(value: unknown): RecentUnlock[] {
  return achievementArray(value).map(item => ({
    id: "",
    name: "",
    unlocked: false,
    discovered: false,
    ...achievementRecord(item)
  }) as RecentUnlock);
}

export function isAchievementScanRunning(response: AchievementsResponse): boolean {
  return response.scan_meta?.status?.state === "running";
}

export function achievementIconEmoji(icon?: string | null): string {
  switch (icon) {
    case "flame": return "🔥";
    case "avalanche": return "⛰️";
    case "nodes": return "🔗";
    case "rocket": return "🚀";
    case "branch": return "🌿";
    case "daemon": return "👻";
    case "clock": return "🕐";
    case "warning": return "⚠️";
    case "wine": return "🍷";
    case "scroll": return "📜";
    case "plug": return "🔌";
    case "lock": return "🔒";
    case "package_skull": return "💀";
    case "restart": return "🔄";
    case "key": return "🔑";
    case "colon": return "️:";
    case "container": return "📦";
    case "melting_clock": return "⏳";
    case "pencil": return "✏️";
    case "blueprint": return "📐";
    case "pixel": return "🎨";
    case "ship": return "🚢";
    case "spark_cursor": return "✨";
    case "needle": return "📍";
    case "hammer_scroll": return "🔨";
    case "anvil": return "⚒️";
    case "crystal": return "💎";
    case "palace": return "🏛️";
    case "dragon": return "🐉";
    case "antenna": return "📡";
    case "puzzle": return "🧩";
    case "rewind": return "⏪";
    case "spiral": return "🌀";
    case "quote": return "💬";
    case "compass": return "🧭";
    case "browser": return "🌐";
    case "terminal": return "💻";
    case "wand": return "🪄";
    case "folder": return "📁";
    case "eye": return "👁️";
    case "wave": return "🌊";
    case "swap": return "🔄";
    case "router": return "📶";
    case "secret": return "❓";
    default: return "🏆";
  }
}

export function formatAchievementTimestamp(epochSeconds: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
  }).format(new Date(epochSeconds * 1000));
}
