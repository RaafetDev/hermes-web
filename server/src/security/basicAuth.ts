import { createHmac, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export interface BasicAuthOptions {
  username: string | undefined;
  password: string | undefined;
  secret: string | undefined;
  realm?: string;
  cookieName?: string;
  maxAgeSeconds?: number;
}

const DEFAULT_COOKIE_NAME = "hermes_web_session";
const DEFAULT_MAX_AGE_SECONDS = 86_400;

export function basicAuthMatches(
  authorization: string | undefined,
  username: string | undefined,
  password: string | undefined
): boolean {
  if (!username || !password || !authorization) return false;
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization.trim());
  if (!match?.[1]) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(match[1], "base64").toString("utf8");
  } catch {
    return false;
  }
  const actual = Buffer.from(decoded, "utf8");
  const expected = Buffer.from(`${username}:${password}`, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function signature(expiresAt: number, secret: string): string {
  return createHmac("sha256", secret).update(String(expiresAt)).digest("base64url");
}

export function createWebAuthSessionToken(expiresAt: number, secret: string): string {
  return `${expiresAt}.${signature(expiresAt, secret)}`;
}

export function verifyWebAuthSessionToken(token: string | undefined, secret: string | undefined, now = Date.now()): boolean {
  if (!token || !secret) return false;
  const separator = token.indexOf(".");
  if (separator <= 0) return false;
  const expiresAt = Number(token.slice(0, separator));
  const receivedSignature = Buffer.from(token.slice(separator + 1), "base64url");
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + 7 * 86_400_000) return false;
  const expectedSignature = Buffer.from(signature(expiresAt, secret), "base64url");
  return receivedSignature.length === expectedSignature.length && timingSafeEqual(receivedSignature, expectedSignature);
}

export function readWebAuthSessionCookie(cookieHeader: string | undefined, cookieName = DEFAULT_COOKIE_NAME): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== cookieName) continue;
    try { return decodeURIComponent(part.slice(separator + 1).trim()); } catch { return undefined; }
  }
  return undefined;
}

export function isWebAuthAuthorized(input: {
  authorization?: string;
  cookie?: string;
  username?: string;
  password?: string;
  secret?: string;
  cookieName?: string;
  now?: number;
}): boolean {
  const cookie = readWebAuthSessionCookie(input.cookie, input.cookieName);
  if (verifyWebAuthSessionToken(cookie, input.secret, input.now)) return true;
  return basicAuthMatches(input.authorization, input.username, input.password);
}

/** Fail-closed HTTP Basic Auth, exchanged for an HttpOnly session cookie for bearer-auth API calls. */
export function createBasicAuthMiddleware(options: BasicAuthOptions): RequestHandler {
  const realm = (options.realm ?? "Hermes Web").replace(/["\\\r\n]/g, "");
  const cookieName = options.cookieName ?? DEFAULT_COOKIE_NAME;
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  return (request, response, next) => {
    if (!options.username || !options.password || !options.secret) {
      response.setHeader("Cache-Control", "no-store");
      response.status(503).json({ error: { code: "WEB_AUTH_NOT_CONFIGURED", message: "Web access authentication is not configured." } });
      return;
    }
    const cookie = readWebAuthSessionCookie(request.get("cookie"), cookieName);
    if (verifyWebAuthSessionToken(cookie, options.secret)) {
      next();
      return;
    }
    if (!basicAuthMatches(request.get("authorization"), options.username, options.password)) {
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("WWW-Authenticate", `Basic realm="${realm}", charset="UTF-8"`);
      response.status(401).end();
      return;
    }
    const expiresAt = Date.now() + maxAgeSeconds * 1000;
    const token = createWebAuthSessionToken(expiresAt, options.secret);
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Set-Cookie", `${cookieName}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Strict${secure}`);
    next();
  };
}
