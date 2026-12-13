export type WebLaunchShortcut = "new-chat" | "history";

export interface WebLaunchIntent {
  sharedDraft: string | null;
  shortcut: WebLaunchShortcut | null;
  cleanUrl: string;
}

/** Parses untrusted Web Share Target payloads as plain text and strips them from browser history. */
export function parseWebLaunchIntent(input: URL): WebLaunchIntent {
  const url = new URL(input.toString());
  const title = url.searchParams.get("title")?.trim() ?? "";
  const text = url.searchParams.get("text")?.trim() ?? "";
  const sharedUrl = url.searchParams.get("url")?.trim() ?? "";
  const parts = [title, text, sharedUrl].filter(Boolean);
  const sharedDraft = parts.length > 0 ? parts.join("\n\n") : null;
  const requestedShortcut = url.searchParams.get("shortcut");
  const shortcut: WebLaunchShortcut | null =
    requestedShortcut === "new-chat" || requestedShortcut === "history" ? requestedShortcut : null;

  for (const key of ["title", "text", "url", "shortcut"]) url.searchParams.delete(key);
  if (url.pathname === "/share-target") url.pathname = "/";
  return { sharedDraft, shortcut, cleanUrl: url.toString() };
}
