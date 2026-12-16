import { describe, expect, it } from "vitest";
import { createSerialWriteQueue } from "./serialWriteQueue";

describe("serial write queue", () => {
  it("commits snapshots in invocation order even when earlier writes are slower", async () => {
    const committed: number[][] = [];
    const queue = createSerialWriteQueue(async (value: number[]) => {
      if (value[0] === 1) await new Promise(resolve => setTimeout(resolve, 10));
      committed.push(value);
    }, value => [...value]);

    const first = [1];
    const firstWrite = queue(first);
    first[0] = 99;
    const secondWrite = queue([2]);

    await Promise.all([firstWrite, secondWrite]);

    expect(committed).toEqual([[1], [2]]);
  });

  it("continues after a failed write without hiding the original error", async () => {
    const committed: number[] = [];
    const queue = createSerialWriteQueue(async (value: number) => {
      if (value === 1) throw new Error("disk full");
      committed.push(value);
    }, value => value);

    await expect(queue(1)).rejects.toThrow("disk full");
    await expect(queue(2)).resolves.toBeUndefined();
    expect(committed).toEqual([2]);
  });
});
