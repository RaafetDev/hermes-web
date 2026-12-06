import compression from "compression";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pino from "pino";
import pinoHttp from "pino-http";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const app = express();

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
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "ws:", "wss:"]
    }
  }
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(",").map((value) => value.trim()).filter(Boolean) ?? false,
  credentials: true
}));
app.use(compression());
app.use(express.json({ limit: "2mb", strict: true }));
app.use(pinoHttp({ logger }));

app.get("/api/health", (_request, response) => {
  response.status(200).json({
    status: "ok",
    service: "hermes-web",
    version: process.env.npm_package_version ?? "0.1.0"
  });
});

app.use((_request, response) => {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  logger.error({ err: error }, "Unhandled request error");
  if (response.headersSent) return;
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
});

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

app.listen(port, "0.0.0.0", () => logger.info({ port }, "Hermes Web server listening"));
