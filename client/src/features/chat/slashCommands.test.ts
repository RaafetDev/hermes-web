import { describe, expect, it } from "vitest";
import { classifySlashCommand, parseReasoningSlashArgs } from "./slashCommands";

describe("Android-compatible slash command routing", () => {
  it("leaves ordinary prompts untouched", () => {
    expect(classifySlashCommand("hello Hermes")).toEqual({ kind: "not-command" });
  });

  it("routes local session and turn commands case-insensitively", () => {
    expect(classifySlashCommand("/INTERRUPT")).toEqual({ kind: "interrupt" });
    expect(classifySlashCommand("/STOP")).toEqual({ kind: "stop" });
    expect(classifySlashCommand("/New")).toEqual({ kind: "new-session" });
    expect(classifySlashCommand("/history")).toEqual({ kind: "open-history" });
    expect(classifySlashCommand("/resume")).toEqual({ kind: "open-history" });
  });

  it("strips queue prefixes and preserves bare-command usage text", () => {
    expect(classifySlashCommand("/queue do the work")).toEqual({ kind: "queue", text: "do the work" });
    expect(classifySlashCommand("/q hello")).toEqual({ kind: "queue", text: "hello" });
    expect(classifySlashCommand("/queue")).toEqual({ kind: "queue", text: "/queue" });
  });

  it("recognizes queue management verbs using the upstream disambiguation rules", () => {
    expect(classifySlashCommand("/queue list")).toEqual({ kind: "queue-management", verb: "list" });
    expect(classifySlashCommand("/q CLEAR")).toEqual({ kind: "queue-management", verb: "clear" });
    expect(classifySlashCommand("/queue rm 2")).toEqual({ kind: "queue-management", verb: "rm" });
    expect(classifySlashCommand("/queue move 1 3")).toEqual({ kind: "queue-management", verb: "move" });
    expect(classifySlashCommand("/queue edit")).toEqual({ kind: "queue-management", verb: "edit" });
    expect(classifySlashCommand("/queue list files")).toEqual({ kind: "queue", text: "list files" });
    expect(classifySlashCommand("/queue remove the dead code")).toEqual({
      kind: "queue", text: "remove the dead code"
    });
  });

  it("routes undo and fork to their dedicated handlers", () => {
    expect(classifySlashCommand("/undo 2")).toEqual({ kind: "undo", count: "2" });
    expect(classifySlashCommand("/UNDO")).toEqual({ kind: "undo", count: "" });
    expect(classifySlashCommand("/fork release branch")).toEqual({ kind: "fork", name: "release branch" });
    expect(classifySlashCommand("/BRANCH")).toEqual({ kind: "fork", name: "" });
    expect(classifySlashCommand("/reasoning high --global")).toEqual({ kind: "reasoning", argument: "high --global" });
  });

  it("routes /model to its dedicated config.set handler", () => {
    expect(classifySlashCommand("/model")).toEqual({ kind: "model", argument: "" });
    expect(classifySlashCommand("/MODEL claude-sonnet --provider anthropic --session")).toEqual({
      kind: "model", argument: "claude-sonnet --provider anthropic --session"
    });
  });

  it("routes /btw to its dedicated context-aware side-question RPC", () => {
    expect(classifySlashCommand("/btw what changed?")).toEqual({ kind: "btw", argument: "what changed?" });
    expect(classifySlashCommand("/BTW")).toEqual({ kind: "btw", argument: "" });
  });

  it("routes /update to the dedicated confirmation and REST action flow", () => {
    expect(classifySlashCommand("/update")).toEqual({ kind: "update" });
    expect(classifySlashCommand("/UPDATE now")).toEqual({ kind: "update" });
  });

  it("routes /compress and /compact to the dedicated session.compress RPC", () => {
    expect(classifySlashCommand("/compress")).toEqual({ kind: "compress", focusTopic: "" });
    expect(classifySlashCommand("/COMPACT focus on API decisions")).toEqual({ kind: "compress", focusTopic: "focus on API decisions" });
  });

  it("forwards only generic commands to slash.exec/command.dispatch", () => {
    expect(classifySlashCommand("/Help now")).toEqual({
      kind: "dispatch", command: "Help now", name: "help", argument: "now"
    });
    expect(classifySlashCommand("/status")).toEqual({
      kind: "dispatch", command: "status", name: "status", argument: ""
    });
  });
});

describe("reasoning slash argument parser", () => {
  it("accepts scope flags in any order and joins remaining values", () => {
    expect(parseReasoningSlashArgs("high --global")).toEqual({ value: "high", scopeName: "global" });
    expect(parseReasoningSlashArgs("--session full")).toEqual({ value: "full", scopeName: "session" });
    expect(parseReasoningSlashArgs("show -g")).toEqual({ value: "show", scopeName: "global" });
    expect(parseReasoningSlashArgs("display full clamp")).toEqual({ value: "display full clamp", scopeName: null });
  });

  it("returns null for bare status queries", () => {
    expect(parseReasoningSlashArgs("")).toBeNull();
    expect(parseReasoningSlashArgs(" --session ")).toBeNull();
  });
});
