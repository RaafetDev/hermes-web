import { describe, expect, it } from "vitest";
import { fenceBusySendPlanAfterTurnChange, resolveBusySendPlan } from "./busySendPolicy";

describe("busy send policy", () => {
  it("uses redirect for CORRECT and steer for GUIDE during a live text-only turn", () => {
    expect(resolveBusySendPlan("CORRECT", true, false, 0)).toEqual({ mode: "CORRECT", route: "REDIRECT" });
    expect(resolveBusySendPlan("GUIDE", true, false, 0)).toEqual({ mode: "GUIDE", route: "STEER" });
  });

  it("queues GUIDE/CORRECT locally when the active send has attachments", () => {
    expect(resolveBusySendPlan("CORRECT", true, false, 1)).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
    expect(resolveBusySendPlan("GUIDE", true, false, 2)).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
  });

  it("queues while an earlier delivery is outstanding but no turn is streaming", () => {
    expect(resolveBusySendPlan("CORRECT", false, true, 0)).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
    expect(resolveBusySendPlan("INTERRUPT", false, true, 0)).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
  });

  it("forces local FIFO queuing while the gateway has paused a reply", () => {
    expect(resolveBusySendPlan("CORRECT", false, false, 0, true)).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
    expect(resolveBusySendPlan("INTERRUPT", false, false, 1, true)).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
  });

  it("interrupts a live turn and preserves attachments for post-terminal submission", () => {
    expect(resolveBusySendPlan("INTERRUPT", true, false, 2)).toEqual({ mode: "INTERRUPT", route: "INTERRUPT" });
  });

  it("submits normally when idle, including a selected QUEUE or INTERRUPT preference", () => {
    expect(resolveBusySendPlan("QUEUE", false, false, 0)).toEqual({ mode: "QUEUE", route: "SUBMIT" });
    expect(resolveBusySendPlan("INTERRUPT", false, false, 0)).toEqual({ mode: "INTERRUPT", route: "SUBMIT" });
  });

  it("never redirects or interrupts a newer turn after an async persistence race", () => {
    expect(fenceBusySendPlanAfterTurnChange(
      { mode: "INTERRUPT", route: "INTERRUPT" }, true, true
    )).toEqual({ mode: "QUEUE", route: "QUEUE_LOCAL" });
    expect(fenceBusySendPlanAfterTurnChange(
      { mode: "CORRECT", route: "REDIRECT" }, true, false
    )).toEqual({ mode: "CORRECT", route: "SUBMIT" });
  });
});
