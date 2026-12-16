import { createServer } from "node:http";
import { app } from "./app.js";
import { attachHermesProxyUpgrade } from "./proxy/hermesProxy.js";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const server = createServer(app);
if (process.env.SERVE_CLIENT === "true") {
  attachHermesProxyUpgrade(server, {
    upstreamUrl: process.env.HERMES_UPSTREAM_URL,
    upstreamHostHeader: process.env.HERMES_UPSTREAM_HOST_HEADER,
    upstreamOrigin: process.env.HERMES_UPSTREAM_ORIGIN,
    upstreamCaBase64: process.env.HERMES_UPSTREAM_CA_BASE64,
    upstreamProxySecret: process.env.HERMES_UPSTREAM_PROXY_SECRET,
    authUsername: process.env.HERMES_WEB_AUTH_USERNAME,
    authPassword: process.env.HERMES_WEB_AUTH_PASSWORD,
    authSecret: process.env.HERMES_WEB_AUTH_SECRET
  });
}

server.listen(port, "0.0.0.0", () => {
  console.info(JSON.stringify({ level: "info", message: "Hermes Web server listening", port }));
});
