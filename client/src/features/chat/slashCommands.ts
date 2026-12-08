export type SlashCommand =
  | { kind: "not-command" }
  | { kind: "interrupt" }
  | { kind: "stop" }
  | { kind: "new-session" }
  | { kind: "open-history" }
  | { kind: "queue"; text: string }
  | { kind: "queue-management"; verb: string }
  | { kind: "undo"; count: string }
  | { kind: "fork"; name: string }
  | { kind: "unsupported-special"; name: string }
  | { kind: "dispatch"; command: string; name: string; argument: string };

const QUEUE_STANDALONE_VERBS = new Set(["list", "ls", "show", "clear"]);
const QUEUE_INDEX_VERBS = new Set(["edit", "set", "rm", "remove", "delete", "del", "pop", "move"]);

/** Pure routing port of the pinned Android SlashCommandDispatcher. */
export function classifySlashCommand(input: string): SlashCommand {
  const command = input.trim();
  if (!command.startsWith("/")) return { kind: "not-command" };

  const [head = "", ...tail] = command.split(/\s+/);
  const name = head.toLowerCase();
  const argument = tail.join(" ");

  switch (name) {
    case "/interrupt":
      return { kind: "interrupt" };
    case "/stop":
      return { kind: "stop" };
    case "/new":
      return { kind: "new-session" };
    case "/resume":
    case "/history":
      return { kind: "open-history" };
    case "/queue":
    case "/q": {
      const tokens = argument.toLowerCase().split(/\s+/).filter(Boolean);
      const verb = tokens[0];
      if (verb && QUEUE_STANDALONE_VERBS.has(verb) && tokens.length === 1) {
        return { kind: "queue-management", verb };
      }
      if (verb && QUEUE_INDEX_VERBS.has(verb) &&
          (tokens.length === 1 || /^\d+$/.test(tokens[1] ?? ""))) {
        return { kind: "queue-management", verb };
      }
      // The upstream keeps a bare /queue as the display text for its usage hint.
      return { kind: "queue", text: argument || command };
    }
    case "/undo":
      return { kind: "undo", count: argument };
    case "/fork":
    case "/branch":
      return { kind: "fork", name: argument };
    case "/model":
    case "/reasoning":
    case "/update":
    case "/btw":
    case "/compress":
    case "/compact":
      // These Android commands have dedicated RPC/REST handlers. Never send them
      // through generic slash dispatch until their dedicated web handlers are ported.
      return { kind: "unsupported-special", name };
    default:
      return {
        kind: "dispatch",
        command: command.slice(1),
        name: name.slice(1),
        argument
      };
  }
}
