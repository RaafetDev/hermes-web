import http, { type IncomingMessage, type Server, type ServerResponse, type OutgoingHttpHeaders } from "node:http";
import https from "node:https";
import type { Duplex } from "node:stream";
import type { RequestHandler } from "express";
import { isWebAuthAuthorized } from "../security/basicAuth.js";

const HOP_BY_HOP_HEADERS = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade"
]);
const WEB_AUTH_COOKIE = "hermes_web_session";

export interface HermesProxyOptions {
  upstreamUrl?: string;
  upstreamHostHeader?: string;
  upstreamOrigin?: string;
  upstreamCaBase64?: string;
  upstreamProxySecret?: string;
  authUsername?: string;
  authPassword?: string;
  authSecret?: string;
}

function parseUpstream(raw: string | undefined): URL | null {
  if (!raw?.trim()) return null;
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new TypeError("Hermes upstream must use HTTP or HTTPS");
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1" || url.hostname === "[::1]";
  if (url.protocol === "http:" && !loopback) throw new TypeError("Remote Hermes upstreams must use HTTPS to protect credentials and transcripts");
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new TypeError("Hermes upstream must be an origin URL without credentials, path, query or fragment");
  }
  return url;
}

function targetForRequest(rawPath: string | undefined, upstream: URL): URL | null {
  if (!rawPath || !rawPath.startsWith("/proxy/")) return null;
  const relative = rawPath.slice("/proxy".length);
  const target = new URL(relative, upstream);
  return target.origin === upstream.origin ? target : null;
}

function stripCookie(cookieHeader: string | string[] | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join("; ") : cookieHeader;
  const kept = raw.split(";").map(part => part.trim()).filter(part => {
    const index = part.indexOf("=");
    return index > 0 && part.slice(0, index).trim() !== name;
  });
  return kept.length ? kept.join("; ") : undefined;
}

function outgoingHeaders(
  incoming: IncomingMessage,
  hostHeader: string,
  origin: string,
  proxySecret?: string
): OutgoingHttpHeaders {
  const headers: OutgoingHttpHeaders = {};
  for (const [rawName, value] of Object.entries(incoming.headers)) {
    const name = rawName.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(name) || name.startsWith("x-forwarded-")) continue;
    if (name === "authorization" && typeof value === "string" && value.startsWith("Basic ")) continue;
    if (name === "cookie") {
      const cookie = stripCookie(value, WEB_AUTH_COOKIE);
      if (cookie) headers.cookie = cookie;
      continue;
    }
    if (value !== undefined) headers[name] = value;
  }
  headers.host = hostHeader;
  headers.origin = origin;
  headers.referer = `${origin}/`;
  if (proxySecret) headers["x-hermes-proxy-secret"] = proxySecret;
  if (incoming.headers.upgrade) {
    headers.connection = "Upgrade";
    headers.upgrade = incoming.headers.upgrade;
  }
  return headers;
}

function rewriteSetCookie(value: string): string {
  let cookie = value.replace(/;\\s*Domain=[^;]*/ig, "");
  const path = /;\\s*Path=([^;]*)/i.exec(cookie);
  if (path) {
    const upstreamPath = path[1]!.trim();
    const proxyPath = upstreamPath === "/" ? "/proxy/" : `/proxy${upstreamPath.startsWith("/") ? upstreamPath : `/${upstreamPath}`}`;
    cookie = cookie.replace(path[0], `; Path=${proxyPath}`);
  } else {
    cookie += "; Path=/proxy/";
  }
  return cookie;
}

function rewriteLocation(value: string, upstreamOrigin: string, internalOrigin: string): string {
  if (value.startsWith("/") && !value.startsWith("/proxy/")) return `/proxy${value}`;
  try {
    const location = new URL(value);
    if (location.origin === upstreamOrigin || location.origin === internalOrigin || location.origin === "http://127.0.0.1:9119" || location.origin === "http://localhost:9119") {
      return `/proxy${location.pathname}${location.search}${location.hash}`;
    }
  } catch {
    // Relative redirects already remain on the proxy origin.
  }
  return value;
}

function copyResponseHeaders(
  upstreamResponse: IncomingMessage,
  response: ServerResponse,
  upstreamOrigin: string,
  internalOrigin: string
): void {
  for (const [name, value] of Object.entries(upstreamResponse.headers)) {
    if (HOP_BY_HOP_HEADERS.has(name.toLowerCase()) || value === undefined) continue;
    if (name.toLowerCase() === "set-cookie") {
      response.setHeader(name, Array.isArray(value) ? value.map(rewriteSetCookie) : rewriteSetCookie(value));
    } else if (name.toLowerCase() === "location" && typeof value === "string") {
      response.setHeader(name, rewriteLocation(value, upstreamOrigin, internalOrigin));
    } else {
      response.setHeader(name, value);
    }
  }
}

export function createHermesProxyMiddleware(options: HermesProxyOptions): RequestHandler {
  const upstream = parseUpstream(options.upstreamUrl);
  const hostHeader = options.upstreamHostHeader ?? "127.0.0.1:9119";
  const origin = options.upstreamOrigin ?? "http://127.0.0.1:9119";
  const upstreamCa = options.upstreamCaBase64 ? Buffer.from(options.upstreamCaBase64, "base64") : undefined;
  return (request, response) => {
    if (!upstream) {
      response.status(503).json({ error: { code: "HERMES_UPSTREAM_NOT_CONFIGURED", message: "Hermes upstream tunnel is not configured." } });
      return;
    }
    const target = targetForRequest(request.originalUrl, upstream);
    if (!target) {
      response.status(400).json({ error: { code: "INVALID_PROXY_PATH", message: "Invalid Hermes proxy path." } });
      return;
    }
    const transport = target.protocol === "https:" ? https : http;
    const proxyRequest = transport.request(target, {
      method: request.method,
      headers: outgoingHeaders(request, hostHeader, origin, options.upstreamProxySecret),
      ...(target.protocol === "https:" && upstreamCa ? { ca: upstreamCa } : {})
    }, upstreamResponse => {
      response.status(upstreamResponse.statusCode ?? 502);
      copyResponseHeaders(upstreamResponse, response, upstream.origin, origin);
      upstreamResponse.pipe(response);
    });
    proxyRequest.on("error", error => {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      response.status(502).json({ error: { code: "HERMES_UPSTREAM_UNAVAILABLE", message: "Hermes dashboard tunnel is unavailable." } });
    });
    request.on("aborted", () => proxyRequest.destroy());
    request.pipe(proxyRequest);
  };
}

function writeUpgradeFailure(socket: Duplex, status: number, label: string): void {
  const body = `${label}\n`;
  socket.end(
    `HTTP/1.1 ${status} ${label}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
  );
}

/** Attach a same-origin WebSocket tunnel; Express middleware does not receive HTTP upgrades. */
export function attachHermesProxyUpgrade(server: Server, options: HermesProxyOptions): void {
  const upstream = parseUpstream(options.upstreamUrl);
  const hostHeader = options.upstreamHostHeader ?? "127.0.0.1:9119";
  const origin = options.upstreamOrigin ?? "http://127.0.0.1:9119";
  const upstreamCa = options.upstreamCaBase64 ? Buffer.from(options.upstreamCaBase64, "base64") : undefined;
  server.on("upgrade", (request, socket, head) => {
    const target = targetForRequest(request.url, upstream ?? new URL("http://127.0.0.1/"));
    if (!request.url?.startsWith("/proxy/")) {
      socket.destroy();
      return;
    }
    if (!isWebAuthAuthorized({
      authorization: request.headers.authorization,
      cookie: request.headers.cookie,
      username: options.authUsername,
      password: options.authPassword,
      secret: options.authSecret
    })) {
      writeUpgradeFailure(socket, 401, "Unauthorized");
      return;
    }
    if (!upstream || !target) {
      writeUpgradeFailure(socket, 503, "Hermes upstream unavailable");
      return;
    }
    const transport = target.protocol === "https:" ? https : http;
    const proxyRequest = transport.request(target, {
      method: "GET",
      headers: outgoingHeaders(request, hostHeader, origin, options.upstreamProxySecret),
      ...(target.protocol === "https:" && upstreamCa ? { ca: upstreamCa } : {})
    });
    proxyRequest.on("upgrade", (upstreamResponse, upstreamSocket, upstreamHead) => {
      const status = upstreamResponse.statusCode ?? 101;
      const statusText = upstreamResponse.statusMessage ?? "Switching Protocols";
      socket.write(`HTTP/1.1 ${status} ${statusText}\r\n`);
      const rawHeaders = upstreamResponse.rawHeaders;
      for (let index = 0; index < rawHeaders.length; index += 2) {
        socket.write(`${rawHeaders[index]}: ${rawHeaders[index + 1]}\r\n`);
      }
      socket.write("\r\n");
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) upstreamSocket.write(head);
      upstreamSocket.pipe(socket);
      socket.pipe(upstreamSocket);
      socket.on("error", () => upstreamSocket.destroy());
      upstreamSocket.on("error", () => socket.destroy());
      socket.on("close", () => upstreamSocket.destroy());
      upstreamSocket.on("close", () => socket.destroy());
    });
    proxyRequest.on("response", upstreamResponse => {
      writeUpgradeFailure(socket, upstreamResponse.statusCode ?? 502, upstreamResponse.statusMessage ?? "Upstream rejected WebSocket");
      upstreamResponse.resume();
    });
    proxyRequest.on("error", () => writeUpgradeFailure(socket, 502, "Hermes WebSocket tunnel unavailable"));
    proxyRequest.end();
  });
}
