import { describe, expect, it } from "vitest";
import {
  profileBotMeta,
  profileEffectiveDescription,
  profileEffectiveTitle,
  profileIsHidden,
  validateProfileName,
  type ProfileInfo
} from "./profiles";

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
    expect(profileBotMeta(profile)).toMatchObject({ title: "Work bot", hidden: true });
    expect(profileEffectiveTitle(profile)).toBe("Work bot");
    expect(profileEffectiveDescription(profile)).toBe("Bot description");
    expect(profileIsHidden(profile)).toBe(true);
  });

  it("falls back to profile fields when bot metadata is absent or malformed", () => {
    const noMeta: ProfileInfo = { name: "personal", display_name: "Personal", description: "Private" };
    expect(profileEffectiveTitle(noMeta)).toBe("Personal");
    expect(profileEffectiveDescription(noMeta)).toBe("Private");
    expect(profileIsHidden(noMeta)).toBe(false);
    expect(profileBotMeta({ name: "bad", ui_meta: { "hermes-bots": "invalid" } })).toBeNull();
  });

  it("matches the exact upstream profile name validator", () => {
    expect(validateProfileName("my-agent_2")).toBeNull();
    expect(validateProfileName("bad name")).toBe("Only letters, numbers, hyphens, and underscores allowed");
    expect(validateProfileName("has.dot")).not.toBeNull();
    expect(validateProfileName("")).not.toBeNull();
  });
});
