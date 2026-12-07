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


test("maps profile management and scope source files to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/Profile.kt"),
    "shared/src/types/profiles.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/profiles/ProfilesScreen.kt"),
    "client/src/features/profiles/"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/session/ProfileSwitchCoordinator.kt"),
    "client/src/App.vue"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/remote/ProfileScopeInterceptor.kt"),
    "client/src/services/http/profileScope.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/ws/WsProfileParams.kt"),
    "shared/src/gateway/profileScope.ts"
  );
});


test("maps analytics source models and UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/AnalyticsResponses.kt"),
    "shared/src/types/analytics.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/AnalyticsSummary.kt"),
    "shared/src/types/analytics.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/analytics/AnalyticsScreen.kt"),
    "client/src/features/analytics/"
  );
});


test("maps achievements models, icon rules and UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/Achievement.kt"),
    "shared/src/types/achievements.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/achievements/AchievementsScreen.kt"),
    "client/src/features/achievements/"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/achievements/AchievementIcon.kt"),
    "shared/src/types/achievements.ts"
  );
});


test("maps log response models and logs UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/LogResponse.kt"),
    "shared/src/types/logs.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/logs/LogsScreen.kt"),
    "client/src/features/logs/"
  );
});


test("maps pairing models and UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/Pairing.kt"),
    "shared/src/types/pairing.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/pairing/PairingScreen.kt"),
    "client/src/features/pairing/"
  );
});

test("maps environment-key source models and UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/EnvVarConfig.kt"),
    "shared/src/types/envVars.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/keys/KeysScreen.kt"),
    "client/src/features/keys/"
  );
});

test("maps billing source models and UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/BillingModels.kt"),
    "shared/src/types/billing.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/ws/BillingRepository.kt"),
    "client/src/services/billing/billingService.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/billing/BillingScreen.kt"),
    "client/src/features/billing/"
  );
});

test("maps billing plan formatting helpers to the shared billing model", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/billing/BillingPlanFormat.kt"),
    "shared/src/types/billing.ts"
  );
});

test("maps OAuth provider source models and UI to their web counterparts", () => {
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/data/model/OAuthProvider.kt"),
    "shared/src/types/oauthProviders.ts"
  );
  assert.equal(
    mapUpstreamPath("app/src/main/java/com/m57/hermescontrol/ui/providers/ProvidersScreen.kt"),
    "client/src/features/providers/"
  );
});
