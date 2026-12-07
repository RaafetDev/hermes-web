import test from "node:test";
import assert from "node:assert/strict";
import { mapUpstreamPath } from "./upstream-lib.js";

test("maps UI source paths to feature modules", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/chat/ChatScreen.kt"),
    "client/src/features/chat/"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/common/HermesButton.kt"),
    "client/src/components/"
  );
});

test("maps networking and models to shared/client/server boundaries", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/ws/HermesWsClient.kt"),
    "shared/src/gateway/ + client/src/services/gateway/"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/Session.kt"),
    "shared/src/types/"
  );
});

test("marks platform-only Android capabilities as blocked", () => {
  assert.match(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/tile/NewChatTileService.kt"),
    /^BLOCKED:/
  );
});


test("maps Cron source models and schedule formatting to their exact web modules", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/CronJob.kt"),
    "shared/src/types/cron.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/CronBlueprint.kt"),
    "shared/src/types/cron.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/cron/CronJobsScreen.kt"),
    "client/src/features/cron/"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/util/CronExpressionFormatter.kt"),
    "client/src/features/cron/cronExpression.ts"
  );
});


test("maps webhook source models and management UI to their exact web modules", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/Webhook.kt"),
    "shared/src/types/webhooks.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/MessagingPlatform.kt"),
    "shared/src/types/webhooks.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/webhooks/WebhooksScreen.kt"),
    "client/src/features/webhooks/"
  );
});
