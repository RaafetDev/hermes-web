import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import { profileBotMeta, type ProfileBotMeta, type ProfileInfo } from "@hermes-web/shared/types";

export interface BotRosterGateway {
  sendRpc<T = unknown>(method: MobileGatewayMethod, params?: Record<string, unknown>): Promise<T>;
}
interface GroupChatRoomMeta {
  name?: string | null;
  roomId?: string | null;
  members?: unknown[] | null;
  updatedAt?: number | null;
  createdAt?: number | null;
  tombstone?: boolean | null;
  log?: Array<{ at?: number | null }> | null;
  [key: string]: unknown;
}
interface GroupChatSyncSnapshot {
  version?: number | null;
  updatedAt?: number | null;
  rooms?: Record<string, GroupChatRoomMeta> | null;
  deleted?: Record<string, number> | null;
}
export interface BotGroupMutationResult {
  warnings: string[];
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function groupsFor(profile: ProfileInfo): string[] {
  const meta = profileBotMeta(profile);
  return [...(meta?.groups ?? []), ...(meta?.group ? [meta.group] : [])]
    .map(value => value.trim()).filter(Boolean)
    .filter((value, index, values) => values.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index);
}
function readGroupSnapshot(profile: ProfileInfo): GroupChatSyncSnapshot | null {
  const raw = profile.ui_meta?.["hermes-bots-groups"];
  if (!isRecord(raw)) return null;
  const rooms = isRecord(raw.rooms) ? raw.rooms as Record<string, GroupChatRoomMeta> : {};
  const deleted = isRecord(raw.deleted) ? raw.deleted as Record<string, number> : {};
  return {
    version: typeof raw.version === "number" ? raw.version : 3,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : undefined,
    rooms,
    deleted
  };
}

/** Mirrors the profile metadata writes used by BotsViewModel.wsClientConfigureBot. */
export class HermesBotRosterService {
  constructor(private readonly gatewayProvider: () => BotRosterGateway | null) {}

  configureBot(name: string, meta: ProfileBotMeta, soul?: string): Promise<unknown> {
    if (!name.trim()) throw new TypeError("Bot profile name is required.");
    const gateway = this.gatewayProvider();
    if (!gateway) throw new Error("Gateway connection is not ready.");
    const botMeta: Record<string, unknown> = {};
    if (meta.title) botMeta.title = meta.title;
    if (meta.description) botMeta.description = meta.description;
    if (meta.avatar) {
      botMeta.avatar = {
        ...(meta.avatar.shape ? { shape: meta.avatar.shape } : {}),
        ...(meta.avatar.color ? { color: meta.avatar.color } : {}),
        ...(meta.avatar.icon ? { icon: meta.avatar.icon } : {})
      };
    }
    if (meta.groups?.length) botMeta.groups = meta.groups;
    const params: Record<string, unknown> = {
      name,
      ui_meta: { "hermes-bots": botMeta }
    };
    if (soul !== undefined) params.soul = soul;
    return gateway.sendRpc(mobileGatewayMethods.PROFILES_CONFIGURE, params);
  }

  private async configureGroupSnapshot(profileName: string, snapshot: GroupChatSyncSnapshot): Promise<void> {
    const gateway = this.gatewayProvider();
    if (!gateway) throw new Error("Gateway connection is not ready.");
    await gateway.sendRpc(mobileGatewayMethods.PROFILES_CONFIGURE, {
      name: profileName,
      ui_meta: { "hermes-bots-groups": snapshot }
    });
  }

  async createGroup(profiles: ProfileInfo[], groupNameInput: string, botNames: string[]): Promise<BotGroupMutationResult> {
    const groupName = groupNameInput.trim();
    const selectedNames = [...new Set(botNames.map(name => name.trim()).filter(Boolean))];
    if (!groupName) throw new TypeError("Group name is required.");
    if (!selectedNames.length) throw new TypeError("Select at least one bot for the group.");
    const warnings: string[] = [];
    for (const name of selectedNames) {
      const profile = profiles.find(item => item.name === name);
      if (!profile) continue;
      const existing = groupsFor(profile);
      if (existing.some(group => group.toLowerCase() === groupName.toLowerCase())) continue;
      try {
        await this.configureBot(name, {
          ...(profileBotMeta(profile) ?? {}),
          groups: [...existing, groupName],
          group: existing[0] ?? groupName
        });
      } catch (cause) {
        warnings.push(name + ": " + (cause instanceof Error ? cause.message : "could not update bot group metadata"));
      }
    }

    const defaultProfile = profiles.find(profile => profile.is_default === true || profile.name === "default") ?? profiles[0];
    if (!defaultProfile) {
      warnings.push("No profile is available to store the cross-device group snapshot.");
      return { warnings };
    }
    const existingSnapshot = readGroupSnapshot(defaultProfile) ?? { version: 3, rooms: {} };
    const now = Date.now();
    const roomKey = "name:" + groupName;
    const deleted = Object.fromEntries(Object.entries(existingSnapshot.deleted ?? {}).filter(([key]) =>
      key.toLowerCase() !== roomKey.toLowerCase() && key.toLowerCase() !== groupName.toLowerCase()
    ));
    const snapshot: GroupChatSyncSnapshot = {
      version: 3,
      updatedAt: now,
      rooms: {
        ...(existingSnapshot.rooms ?? {}),
        [roomKey]: { name: groupName, members: selectedNames, updatedAt: now, createdAt: now }
      },
      deleted
    };
    try {
      await this.configureGroupSnapshot(defaultProfile.name, snapshot);
    } catch (cause) {
      warnings.push("Group snapshot: " + (cause instanceof Error ? cause.message : "could not sync group metadata"));
    }
    return { warnings };
  }

  async disbandGroup(profiles: ProfileInfo[], groupNameInput: string): Promise<BotGroupMutationResult> {
    const groupName = groupNameInput.trim();
    if (!groupName) throw new TypeError("Group name is required.");
    const warnings: string[] = [];
    for (const profile of profiles) {
      const existing = groupsFor(profile);
      if (!existing.some(group => group.toLowerCase() === groupName.toLowerCase())) continue;
      const filtered = existing.filter(group => group.toLowerCase() !== groupName.toLowerCase());
      try {
        await this.configureBot(profile.name, {
          ...(profileBotMeta(profile) ?? {}),
          groups: filtered,
          group: filtered[0] ?? null
        });
      } catch (cause) {
        warnings.push(profile.name + ": " + (cause instanceof Error ? cause.message : "could not remove bot group metadata"));
      }
    }

    const defaultProfile = profiles.find(profile => profile.is_default === true || profile.name === "default") ?? profiles[0];
    const existingSnapshot = defaultProfile ? readGroupSnapshot(defaultProfile) : null;
    if (defaultProfile && existingSnapshot) {
      const normalizedName = groupName.toLowerCase();
      const updatedRooms = Object.fromEntries(Object.entries(existingSnapshot.rooms ?? {}).filter(([key, room]) => {
        const normalizedKey = key.toLowerCase();
        const normalizedRoomName = room.name?.toLowerCase();
        return normalizedKey !== normalizedName &&
          normalizedKey !== "name:" + normalizedName &&
          normalizedKey !== "id:" + normalizedName &&
          normalizedRoomName !== normalizedName;
      }));
      const now = Date.now();
      const snapshot: GroupChatSyncSnapshot = {
        ...existingSnapshot,
        version: 3,
        updatedAt: now,
        rooms: updatedRooms,
        deleted: { ...(existingSnapshot.deleted ?? {}), ["name:" + groupName]: now }
      };
      try {
        await this.configureGroupSnapshot(defaultProfile.name, snapshot);
      } catch (cause) {
        warnings.push("Group snapshot: " + (cause instanceof Error ? cause.message : "could not sync group tombstone"));
      }
    }
    return { warnings };
  }
}
