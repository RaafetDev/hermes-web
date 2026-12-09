import type { BusySendMode } from "./pendingSendStore";

export type BusySendRoute = "SUBMIT" | "QUEUE_LOCAL" | "REDIRECT" | "STEER" | "INTERRUPT";

export interface BusySendPlan {
  mode: BusySendMode;
  route: BusySendRoute;
}

/** Mirror ChatViewModel.sendMessage's busy-mode and attachment fallback rules. */
export function resolveBusySendPlan(
  selectedMode: BusySendMode,
  wasStreaming: boolean,
  hasOutstandingDelivery: boolean,
  attachmentCount: number,
  replyPaused = false
): BusySendPlan {
  if (replyPaused) return { mode: "QUEUE", route: "QUEUE_LOCAL" };
  const busy = wasStreaming || hasOutstandingDelivery;
  let mode = selectedMode;

  if (!wasStreaming && hasOutstandingDelivery && selectedMode === "INTERRUPT") {
    mode = "QUEUE";
  } else if (busy && selectedMode !== "INTERRUPT" && (attachmentCount > 0 || !wasStreaming)) {
    mode = "QUEUE";
  }

  if (!busy) return { mode, route: "SUBMIT" };
  if (mode === "QUEUE") return { mode, route: "QUEUE_LOCAL" };
  if (mode === "INTERRUPT") return { mode, route: "INTERRUPT" };
  if (mode === "GUIDE" && attachmentCount === 0) return { mode, route: "STEER" };
  if (mode === "CORRECT" && attachmentCount === 0) return { mode, route: "REDIRECT" };
  return { mode: "QUEUE", route: "QUEUE_LOCAL" };
}

/**
 * If the turn observed when the user pressed Send has changed while local
 * attachment bytes were being persisted, never interrupt or redirect a newer
 * turn. Queue behind the new owner instead.
 */
export function fenceBusySendPlanAfterTurnChange(
  plan: BusySendPlan,
  turnChanged: boolean,
  busyNow: boolean
): BusySendPlan {
  if (!turnChanged) return plan;
  if (busyNow) return { mode: "QUEUE", route: "QUEUE_LOCAL" };
  if (plan.route === "INTERRUPT" || plan.route === "REDIRECT" || plan.route === "STEER") {
    return { mode: "CORRECT", route: "SUBMIT" };
  }
  return plan;
}
