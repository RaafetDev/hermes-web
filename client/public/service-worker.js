const CACHE_NAME = "hermes-web-shell-v2";
const SHELL_ASSETS = ["/", "/manifest.webmanifest", "/hermes-icon.svg"];
const SHARE_DATABASE = "hermes-web-share-inbox";
const SHARE_STORE = "inbox";
const SHARE_RECORD_KEY = "pending";
const MAX_SHARE_FILES = 8;
const MAX_SHARE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SHARE_TOTAL_BYTES = 20 * 1024 * 1024;

function sanitizeShareName(value) {
  const name = String(value || "")
    .split(/[\\\\/]/)
    .at(-1)
    .split("").filter(character => { const code = character.charCodeAt(0); return code >= 32 && code !== 127; }).join("")
    .trim();
  return name && name !== "." && name !== ".." ? name.slice(0, 240) : "file";
}

function openShareDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SHARE_DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SHARE_STORE)) {
        request.result.createObjectStore(SHARE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Share inbox database unavailable"));
    request.onblocked = () => reject(new Error("Share inbox database upgrade blocked"));
  });
}

async function stageShareRequest(request) {
  const form = await request.formData();
  const title = String(form.get("title") || "").trim();
  const text = String(form.get("text") || "").trim();
  const sharedUrl = String(form.get("url") || "").trim();
  const body = [text, sharedUrl].filter(Boolean).join("\n");
  const sharedText = body
    ? (title && !body.includes(title) ? `${title}\n${body}` : body)
    : null;
  const candidates = form.getAll("files").filter(value =>
    typeof File !== "undefined" && value instanceof File
  );
  const files = [];
  const failed = [];
  let remaining = MAX_SHARE_TOTAL_BYTES;

  for (const candidate of candidates) {
    const name = sanitizeShareName(candidate.name);
    if (
      files.length >= MAX_SHARE_FILES ||
      candidate.size <= 0 ||
      candidate.size > MAX_SHARE_FILE_BYTES ||
      candidate.size > remaining
    ) {
      failed.push(name);
      continue;
    }
    files.push({
      name,
      type: candidate.type || "application/octet-stream",
      lastModified: candidate.lastModified || Date.now(),
      blob: candidate
    });
    remaining -= candidate.size;
  }

  const database = await openShareDatabase();
  try {
    const transaction = database.transaction(SHARE_STORE, "readwrite");
    transaction.objectStore(SHARE_STORE).put({
      text: sharedText,
      files,
      failed,
      createdAt: Date.now()
    }, SHARE_RECORD_KEY);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("Share inbox write failed"));
      transaction.onabort = () => reject(transaction.error || new Error("Share inbox write aborted"));
    });
  } finally {
    database.close();
  }
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("hermes-web-shell-") && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith((async () => {
      try {
        await stageShareRequest(request);
        return Response.redirect(new URL("/?shared=1", self.location.origin), 303);
      } catch {
        return Response.redirect(new URL("/?share-error=1", self.location.origin), 303);
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/proxy/")) return;
  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        return (await caches.match("/")) || new Response("Hermes Web is offline.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  if (url.pathname === "/manifest.webmanifest" || url.pathname === "/hermes-icon.svg" || url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === "basic") await cache.put(request, response.clone());
      return response;
    })());
  }
});
