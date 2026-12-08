export interface NotificationPreferences {
  notifySessionCompletions: boolean;
}
export type BrowserNotificationPermission = "granted" | "denied" | "default" | "unsupported";
export interface NotificationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface NotificationEnvironment {
  permission(): BrowserNotificationPermission;
  requestPermission(): Promise<BrowserNotificationPermission>;
  isHidden(): boolean;
  show(title: string, options: { body: string; tag: string }, onClick: () => void): void;
}
const STORAGE_KEY = "hermes-web.notification-preferences.v1";
const DEFAULTS: NotificationPreferences = { notifySessionCompletions: false };

function browserStorage(): NotificationStorage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; }
  catch { return null; }
}
const browserEnvironment: NotificationEnvironment = {
  permission: () => typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  requestPermission: async () => typeof Notification === "undefined" ? "unsupported" : await Notification.requestPermission(),
  isHidden: () => typeof document !== "undefined" && document.visibilityState !== "visible",
  show: (title, options, onClick) => {
    const notification = new Notification(title, options);
    notification.onclick = () => { window.focus(); notification.close(); onClick(); };
  }
};

/** Browser-only notification delivery. It never claims background delivery after the tab is closed/suspended. */
export class BrowserNotificationService {
  private preferences: NotificationPreferences;
  private readonly recentCompletions = new Set<string>();

  constructor(
    private readonly storage: NotificationStorage | null = browserStorage(),
    private readonly environment: NotificationEnvironment = browserEnvironment
  ) {
    this.preferences = this.read();
  }

  getPreferences(): NotificationPreferences {
    return { ...this.preferences };
  }
  get permission(): BrowserNotificationPermission {
    return this.environment.permission();
  }
  setNotifySessionCompletions(enabled: boolean): NotificationPreferences {
    this.preferences = { ...this.preferences, notifySessionCompletions: enabled };
    try { this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.preferences)); } catch { /* private mode/storage denial */ }
    return this.getPreferences();
  }
  async requestPermission(): Promise<BrowserNotificationPermission> {
    return this.environment.requestPermission();
  }

  notifySessionCompletion(event: { sessionId?: string | null; completionId?: string | null; text?: string | null; paused?: boolean }): boolean {
    if (!this.preferences.notifySessionCompletions || !this.environment.isHidden() || this.environment.permission() !== "granted" || event.paused) return false;
    const identity = event.completionId?.trim() || event.sessionId?.trim() || "";
    if (identity && this.recentCompletions.has(identity)) return false;
    const body = (event.text ?? "").replace(/\s+/g, " ").trim().slice(0, 100) || "Hermes finished a response.";
    const tag = "hermes-session-completion-" + (identity || "latest");
    try {
      this.environment.show("Hermes", { body, tag }, () => undefined);
      if (identity) {
        this.recentCompletions.add(identity);
        if (this.recentCompletions.size > 128) this.recentCompletions.delete(this.recentCompletions.values().next().value as string);
      }
      return true;
    } catch {
      return false;
    }
  }

  private read(): NotificationPreferences {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULTS };
      return { notifySessionCompletions: (value as Record<string, unknown>).notifySessionCompletions === true };
    } catch {
      return { ...DEFAULTS };
    }
  }
}
