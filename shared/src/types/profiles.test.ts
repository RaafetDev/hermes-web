import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  profileBotMeta,
  profileEffectiveDescription,
  profileEffectiveTitle,
  profileIsHidden,
  validateProfileName,
  type ProfileInfo
} from "./profiles.js";

describe("profile metadata and validation", () => {
  const profile: ProfileInfo = {
    name: "work",
    display_name: "Work display",
    description: "Server description",
    ui_meta: {
      "hermes-bots": {
        title: "Work bot",
        description: "Bot description",
        hidden: true
      }
    }
  };

  it("uses Hermes bot metadata before profile display fields", () => {
    assert.deepEqual(profileBotMeta(profile), { title: "Work bot", description: "Bot description", hidden: true });
    assert.equal(profileEffectiveTitle(profile), "Work bot");
    assert.equal(profileEffectiveDescription(profile), "Bot description");
    assert.equal(profileIsHidden(profile), true);
  });

  it("falls back to profile fields when bot metadata is absent or malformed", () => {
    const noMeta: ProfileInfo = { name: "personal", display_name: "Personal", description: "Private" };
    assert.equal(profileEffectiveTitle(noMeta), "Personal");
    assert.equal(profileEffectiveDescription(noMeta), "Private");
    assert.equal(profileIsHidden(noMeta), false);
    assert.equal(profileBotMeta({ name: "bad", ui_meta: { "hermes-bots": "invalid" } }), null);
  });

  it("matches the exact upstream profile name validator", () => {
    assert.equal(validateProfileName("my-agent_2"), null);
    assert.equal(validateProfileName("bad name"), "Only letters, numbers, hyphens, and underscores allowed");
    assert.notEqual(validateProfileName("has.dot"), null);
    assert.notEqual(validateProfileName(""), null);
  });
});
