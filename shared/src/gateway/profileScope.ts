/** Profile-scoped gateway RPC methods from WsMethods.PROFILE_SCOPED_METHODS.kt. */
export const PROFILE_SCOPED_GATEWAY_METHODS = new Set([
  "session.create", "session.list", "model.options", "commands.catalog",
  "connectors.catalog", "connectors.accounts", "connectors.accounts.remove",
  "connectors.tools", "connectors.policy.get", "connectors.policy.set",
  "session.resume", "session.delete", "session.status", "session.workspace.move",
  "session.export", "session.archive", "config.get", "config.set",
  "verification.status", "projects.list", "projects.create", "projects.update",
  "projects.delete", "projects.archive", "projects.add_folder",
  "projects.remove_folder", "projects.set_primary", "projects.discover_repos",
  "plugins.manage", "subagent.roster", "mcp.servers.status",
  "pet.info", "pet.info.meta", "pet.cells", "pet.gallery", "pet.select",
  "pet.remove", "pet.export", "pet.rename", "pet.thumb", "pet.disable", "pet.scale",
  "session.interrupt", "session.redirect", "session.steer", "session.title",
  "session.branch", "session.branch_whole", "session.compress", "session.events.since",
  "session.context_breakdown", "session.usage", "session.stats",
  "session.account_usage", "session.mutate", "session.active_list",
  "prompt.submit", "prompt.cancel", "prompt.receipt", "prompt.btw",
  "clarify.respond", "clarify.lock", "approval.respond", "approval.received",
  "approval.pending", "command.dispatch", "slash.exec", "image.attach_bytes",
  "file.attach", "process.list", "process.kill", "process.stop",
  "subagent.list", "subagent.tail", "subagent.interrupt", "subagent.steer",
  "connectors.list", "connectors.connect"
]);

/** Explicit caller profile wins; only source-allowlisted methods are decorated. */
export function decorateGatewayProfileParams(
  method: string,
  params: Record<string, unknown>,
  activeProfile?: string | null
): Record<string, unknown> {
  if (!activeProfile || !PROFILE_SCOPED_GATEWAY_METHODS.has(method) || Object.hasOwn(params, "profile")) {
    return params;
  }
  return { ...params, profile: activeProfile };
}
