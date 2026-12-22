import compression from "compression";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { createBasicAuthMiddleware } from "./security/basicAuth.js";
import { createHermesProxyMiddleware } from "./proxy/hermesProxy.js";
import { fileURLToPath } from "node:url";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      // The dashboard endpoint is user-configurable, so allow its HTTPS/HTTP API and WS transports.
      connectSrc: ["'self'", "https:", "http:", "ws:", "wss:"]
    }
  }
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(",").map((value) => value.trim()).filter(Boolean) ?? false,
  credentials: true
}));
app.use(compression());
app.use((request, response, next) => {
  const startedAt = Date.now();
  response.on("finish", () => {
    console.info(JSON.stringify({
      level: "info",
      method: request.method,
      path: request.path,
      statusCode: response.statusCode,
      durationMs: Date.now() - startedAt
    }));
  });
  next();
});

app.get("/api/health", (_request, response) => {
  response.status(200).json({
    status: "ok",
    service: "hermes-web",
    version: process.env.npm_package_version ?? "0.1.0"
  });
});

if (process.env.SERVE_CLIENT === "true") {
  app.use(createBasicAuthMiddleware({
    username: process.env.HERMES_WEB_AUTH_USERNAME,
    password: process.env.HERMES_WEB_AUTH_PASSWORD,
    secret: process.env.HERMES_WEB_AUTH_SECRET
  }));
}

if (process.env.SERVE_CLIENT === "true") {
  const proxyEnabled = Boolean(process.env.HERMES_UPSTREAM_URL?.trim());
  const proxyManagedAuth = process.env.HERMES_PROXY_MANAGED_AUTH === "true";
  app.get("/config.js", (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.type("application/javascript").send(
      `window.__HERMES_WEB_CONFIG__ = { proxyEnabled: ${proxyEnabled}, proxyManagedAuth: ${proxyManagedAuth}, defaultBaseUrl: ${proxyEnabled ? "window.location.origin + '/proxy/'" : "null"} };`
    );
  });
  app.use("/proxy", createHermesProxyMiddleware({
    upstreamUrl: process.env.HERMES_UPSTREAM_URL,
    upstreamHostHeader: process.env.HERMES_UPSTREAM_HOST_HEADER,
    upstreamOrigin: process.env.HERMES_UPSTREAM_ORIGIN,
    upstreamCaBase64: process.env.HERMES_UPSTREAM_CA_BASE64,
    upstreamProxySecret: process.env.HERMES_UPSTREAM_PROXY_SECRET,
    authUsername: process.env.HERMES_WEB_AUTH_USERNAME,
    authPassword: process.env.HERMES_WEB_AUTH_PASSWORD,
    authSecret: process.env.HERMES_WEB_AUTH_SECRET
  }));
  // Keep the proxy before body parsing so uploads and streaming requests stay byte-for-byte intact.
  app.use(express.json({ limit: "2mb", strict: true }));
}

if (process.env.SERVE_CLIENT === "true") {
  const clientDist = fileURLToPath(new URL("../../client/dist/", import.meta.url));
  app.use((request, response, next) => {
    if (request.path === "/service-worker.js" || request.path === "/manifest.webmanifest") {
      response.setHeader("Cache-Control", "no-cache");
    }
    next();
  });
  app.use(express.static(clientDist, {
    index: false,
    fallthrough: true,
    maxAge: "1y",
    immutable: true
  }));
  app.use((request, response, next) => {
    if (request.method !== "GET" || request.path.startsWith("/api/") || !request.accepts("html")) {
      next();
      return;
    }
    response.setHeader("Cache-Control", "no-cache");
    response.sendFile(fileURLToPath(new URL("../../client/dist/index.html", import.meta.url)));
  });
}

app.use((_request, response) => {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error(JSON.stringify({ level: "error", message: "Unhandled request error", error: String(error) }));
  if (response.headersSent) return;
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
});
