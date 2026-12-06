import { describe, expect, it } from "vitest";
import { classifySlashCommand } from "./slashCommands";

describe("Android-compatible slash command routing", () => {
  it("leaves ordinary prompts untouched", () => {
    expect(classifySlashCommand("hello Hermes")).toEqual({ kind: "not-command" });
  });
  it("routes local commands case-insensitively", () => {
    expect(classifySlashCommand("/INTERRUPT")).toEqual({ kind: "interrupt" });
    expect(classifySlashCommand("/STOP")).toEqual({ kind: "stop" });
    expect(classifySlashCommand("/New")).toEqual({ kind: "new-session" });
    expect(classifySlashCommand("/history")).toEqual({ kind: "open-history" });
    expect(classifySlashCommand("/resume")).toEqual({ kind: "open-history" });
  });
  it("strips queue prefixes from queued prompt bubbles", () => {
    expect(classifySlashCommand("/queue do the work")).toEqual({ kind: "queue", text: "do the work" });
    expect(classifySlashCommand("/q hello")).toEqual({ kind: "queue", text: "hello" });
    expect(classifySlashCommand("/queue")).toEqual({ kind: "queue", text: "/queue" });
  });
  it("recognizes queue management verbs only in the upstream forms", () => {
    expect(classifySlashCommand("/queue list")).toEqual({ kind: "queue-management", verb: "list" });
    expect(classifySlashCommand("/q move 1 3")).toEqual({ kind: "queue-management", verb: "move" });
    expect(classifySlashCommand("/queue list files")).toEqual({ kind: "queue", text: "list files" });
    expect(classifySlashCommand("/queue remove the dead code")).toEqual({
      kind: "queue", text: "remove the dead code"
    });
  });
  it("forwards generic commands to slash.exec with normalized command and arguments", () => {
    expect(classifySlashCommand("/Help now")).toEqual({
      kind: "dispatch", command: "Help now", name: "help", argument: "now"
    });
  });
});
