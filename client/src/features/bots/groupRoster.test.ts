import { describe, expect, it } from "vitest";
import { buildBotGroups } from "./groupRoster";
import type { ProfileInfo } from "@hermes-web/shared/types";

describe("buildBotGroups", () => {
  it("combines bot metadata with the default profile sync snapshot", () => {
    const profiles: ProfileInfo[] = [
      { name: "default", is_default: true, ui_meta: { "hermes-bots-groups": {
        version: 3,
        rooms: {
          "name:research": { name: "Research", members: ["worker", "Remote Bot"], updatedAt: 100, log: [{ at: 120 }] },
          "name:archived": { name: "Archived", members: ["worker"], tombstone: true }
        },
        deleted: { "name:deleted": 130 }
      } } },
      { name: "worker", ui_meta: { "hermes-bots": { groups: ["Research"] } } },
      { name: "writer", ui_meta: { "hermes-bots": { group: "Writing" } } }
    ];
    const groups = buildBotGroups(profiles);
    expect(groups.map(group => group.name)).toEqual(["Research", "Writing"]);
    expect(groups[0]?.members.map(member => member.name)).toEqual(["worker", "Remote Bot"]);
    expect(groups[0]?.lastActivity).toBe(120);
    expect(groups[1]?.members.map(member => member.name)).toEqual(["writer"]);
  });

  it("excludes deleted snapshot keys and includes metadata-only groups", () => {
    const profiles: ProfileInfo[] = [
      { name: "default", is_default: true, ui_meta: { "hermes-bots-groups": {
        rooms: { "name:retired": { name: "Retired", members: ["bot"] } },
        deleted: { "name:retired": 200 }
      } } },
      { name: "bot", ui_meta: { "hermes-bots": { groups: ["Ops", "ops"] } } }
    ];
    expect(buildBotGroups(profiles).map(group => group.name)).toEqual(["Ops"]);
  });
});
