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
    "shared/types/"
  );
});

test("marks platform-only Android capabilities as blocked", () => {
  assert.match(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/tile/NewChatTileService.kt"),
    /^BLOCKED:/
  );
});
