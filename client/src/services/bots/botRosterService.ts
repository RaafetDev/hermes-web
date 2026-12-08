import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import type { ProfileBotMeta } from "@hermes-web/shared/types";

export interface BotRosterGateway {
  sendRpc<T = unknown>(method: MobileGatewayMethod, params?: Record<string, unknown>): Promise<T>;
}

/** The Bots roster writes only the hermes-bots UI metadata section via profiles.configure. */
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
}
