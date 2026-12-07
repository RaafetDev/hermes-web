import { describe, expect, it } from "vitest";
import { cronToHumanReadable } from "./cronExpression";

describe("CronExpressionFormatter Android parity", () => {
  it("ports the upstream human-readable examples", () => {
    expect(cronToHumanReadable("0 9,21 * * *")).toBe("At 09:00 and 21:00 every day");
    expect(cronToHumanReadable("30 8 * * 1-5")).toBe("At 08:30 Monday through Friday");
    expect(cronToHumanReadable("0 0 * * *")).toBe("Every day at midnight");
    expect(cronToHumanReadable("*/15 * * * *")).toBe("Every 15 minutes");
    expect(cronToHumanReadable("0 9 * * 1")).toBe("Every Monday at 09:00");
    expect(cronToHumanReadable("0 6 * * 0")).toBe("Every Sunday at 06:00");
    expect(cronToHumanReadable("0 12 1 * *")).toBe("On the 1st of every month at 12:00");
    expect(cronToHumanReadable("0 0 1 1 *")).toBe("On January 1st at midnight");
    expect(cronToHumanReadable("0 */2 * * *")).toBe("Every 2 hours");
  });

  it("preserves malformed expressions and invalid non-uniform step intervals", () => {
    expect(cronToHumanReadable("invalid cron string")).toBe("invalid cron string");
    expect(cronToHumanReadable("0 9 * *")).toBe("0 9 * *");
    for (const schedule of ["*/7 * * * *", "*/40 * * * *", "*/45 * * * *", "0 */5 * * *", "0 */7 * * *"]) {
      expect(cronToHumanReadable(schedule)).toBe(schedule);
    }
    for (const schedule of ["*/0 * * * *", "*/-1 * * * *", "*/60 * * * *", "0 */0 * * *", "0 */24 * * *"]) {
      expect(cronToHumanReadable(schedule)).toBe(schedule);
    }
  });

  it("preserves uniform intervals and catches out-of-range fields", () => {
    expect(cronToHumanReadable("*/2 * * * *")).toBe("Every 2 minutes");
    expect(cronToHumanReadable("*/30 * * * *")).toBe("Every 30 minutes");
    expect(cronToHumanReadable("0 */3 * * *")).toBe("Every 3 hours");
    expect(cronToHumanReadable("0 */12 * * *")).toBe("Every 12 hours");
    expect(cronToHumanReadable("0 12 1 15 *")).toBe("Raw: 0 12 1 15 *");
    expect(cronToHumanReadable("0 9 * * 8")).toBe("Raw: 0 9 * * 8");
  });
});
