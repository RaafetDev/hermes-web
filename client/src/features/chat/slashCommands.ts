export type SlashCommand =
  | { kind: "not-command" }
  | { kind: "interrupt" }
  | { kind: "stop" }
  | { kind: "new-session" }
  | { kind: "open-history" }
  | { kind: "queue"; text: string }
  | { kind: "queue-management"; verb: string }
  | { kind: "dispatch"; command: string; name: string; argument: string };

/** Pure command routing mirrored from the pinned Android SlashCommandDispatcher. */
export function classifySlashCommand(input: string): SlashCommand {
  const command = input.trim();
  if (!command.startsWith("/")) return { kind: "not-command" };
  const [head = "", ...tail] = command.split(/\s+/);
  const name = head.toLowerCase();
  const argument = tail.join(" ");

  if (name === "/interrupt") return { kind: "interrupt" };
  if (name === "/stop") return { kind: "stop" };
  if (name === "/new") return { kind: "new-session" };
  if (name === "/resume" || name === "/history") return { kind: "open-history" };
  if (name === "/queue" || name === "/q") {
    const tokens = argument.toLowerCase().split(/\s+/).filter(Boolean);
    const verb = tokens[0];
    const standalone = new Set(["list", "ls", "show", "clear"]);
    const indexed = new Set(["edit", "set", "rm", "remove", "delete", "del", "pop", "move"]);
    if (verb && standalone.has(verb) && tokens.length === 1) {
      return { kind: "queue-management", verb };
    }
    if (verb && indexed.has(verb) &&
        (tokens.length === 1 || /^\d+$/.test(tokens[1] ?? ""))) {
      return { kind: "queue-management", verb };
    }
    return { kind: "queue", text: argument || command };
  }
  return {
    kind: "dispatch",
    command: command.slice(1),
    name: name.slice(1),
    argument
  };
}
