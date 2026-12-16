import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export interface BasicAuthOptions {
  username: string | undefined;
  password: string | undefined;
  realm?: string;
}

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

/** Fail-closed HTTP Basic Auth for the single-user hosted UI. */
export function createBasicAuthMiddleware(options: BasicAuthOptions): RequestHandler {
  const realm = (options.realm ?? "Hermes Web").replace(/["\\\r\n]/g, "");
  return (request, response, next) => {
    if (!options.username || !options.password) {
      response.setHeader("Cache-Control", "no-store");
      response.status(503).json({ error: { code: "WEB_AUTH_NOT_CONFIGURED", message: "Web access authentication is not configured." } });
      return;
    }
    if (!basicAuthMatches(request.get("authorization"), options.username, options.password)) {
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("WWW-Authenticate", `Basic realm="${realm}", charset="UTF-8"`);
      response.status(401).end();
      return;
    }
    next();
  };
}
