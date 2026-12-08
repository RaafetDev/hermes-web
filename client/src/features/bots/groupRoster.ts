import {
  profileBotMeta,
  profileEffectiveTitle,
  type ProfileInfo
} from "@hermes-web/shared/types";

export interface BotGroupInfo {
  name: string;
  members: ProfileInfo[];
  lastActivity: number;
}
interface GroupSnapshotRoom {
  name?: string | null;
  roomId?: string | null;
  members?: unknown[] | null;
  tombstone?: boolean | null;
  updatedAt?: number | null;
  log?: Array<{ at?: number | null }> | null;
}
interface GroupSnapshot {
  rooms?: Record<string, GroupSnapshotRoom> | null;
  deleted?: Record<string, number> | null;
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function groupNames(profile: ProfileInfo): string[] {
  const meta = profileBotMeta(profile);
  return [...(meta?.groups ?? []), ...(meta?.group ? [meta.group] : [])]
    .map(value => value.trim()).filter(Boolean)
    .filter((value, index, values) => values.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index);
}
function snapshotOf(profile: ProfileInfo | undefined): GroupSnapshot | null {
  const raw = profile?.ui_meta?.["hermes-bots-groups"];
  if (!record(raw)) return null;
  return {
    rooms: record(raw.rooms) ? raw.rooms as Record<string, GroupSnapshotRoom> : {},
    deleted: record(raw.deleted) ? raw.deleted as Record<string, number> : {}
  };
}
function memberNames(room: GroupSnapshotRoom | undefined): string[] {
  return (room?.members ?? []).map(member => {
    if (typeof member === "string") return member;
    if (!record(member)) return "";
    return typeof member.name === "string" ? member.name : typeof member.handle === "string" ? member.handle : "";
  }).filter(Boolean);
}

export function buildBotGroups(profiles: ProfileInfo[]): BotGroupInfo[] {
  const defaultProfile = profiles.find(profile => profile.is_default === true || profile.name === "default") ?? profiles[0];
  const snapshot = snapshotOf(defaultProfile);
  const deletedKeys = new Set(Object.keys(snapshot?.deleted ?? {}).map(key => key.toLowerCase()));
  const names = new Map<string, string>();

  for (const profile of profiles) {
    for (const name of groupNames(profile)) {
      if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
  }
  const rooms = snapshot?.rooms ?? {};
  for (const [key, room] of Object.entries(rooms)) {
    if (room.tombstone === true) continue;
    const roomName = room.name?.trim() || key.replace(/^(name:|id:)/i, "").trim();
    const lower = roomName.toLowerCase();
    if (!roomName || deletedKeys.has(key.toLowerCase()) ||
      deletedKeys.has("name:" + (room.name ?? "").toLowerCase()) ||
      deletedKeys.has("id:" + (room.roomId ?? "").toLowerCase())) continue;
    if (!names.has(lower)) names.set(lower, roomName);
  }

  return [...names.values()].map(name => {
    const matchingRoom = rooms[name] ?? rooms["name:" + name] ?? rooms["id:" + name] ??
      Object.values(rooms).find(room => room.name?.toLowerCase() === name.toLowerCase());
    const roomNames = memberNames(matchingRoom).map(member => member.toLowerCase());
    const members = profiles.filter(profile =>
      groupNames(profile).some(group => group.toLowerCase() === name.toLowerCase()) ||
      roomNames.includes(profile.name.toLowerCase()) ||
      roomNames.includes(profileEffectiveTitle(profile).toLowerCase())
    );
    for (const memberName of memberNames(matchingRoom)) {
      const found = members.some(profile => profile.name.toLowerCase() === memberName.toLowerCase() ||
        profileEffectiveTitle(profile).toLowerCase() === memberName.toLowerCase());
      if (!found) members.push({ name: memberName } as ProfileInfo);
    }
    const fallbackMembers = members.length === 0 && name.includes(",")
      ? profiles.filter(profile => name.split(",").map(value => value.trim().toLowerCase()).includes(profile.name.toLowerCase()))
      : members;
    const log = matchingRoom?.log ?? [];
    const logActivity = log.length ? log[log.length - 1]?.at ?? 0 : 0;
    return { name, members: fallbackMembers, lastActivity: logActivity || matchingRoom?.updatedAt || 0 };
  }).sort((a, b) => b.lastActivity - a.lastActivity || a.name.localeCompare(b.name));
}
