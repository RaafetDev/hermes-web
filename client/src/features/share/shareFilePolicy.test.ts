import { describe, expect, it } from "vitest";
import {
  MAX_SHARED_FILE_BYTES,
  MAX_SHARED_FILE_COUNT,
  MAX_SHARED_TOTAL_BYTES,
  sanitizeSharedFileName,
  selectSharedFiles
} from "./shareFilePolicy";

describe("shared file policy", () => {
  it("matches the Android inbox count and byte limits", () => {
    expect(MAX_SHARED_FILE_COUNT).toBe(8);
    expect(MAX_SHARED_FILE_BYTES).toBe(10 * 1024 * 1024);
    expect(MAX_SHARED_TOTAL_BYTES).toBe(20 * 1024 * 1024);
  });

  it("strips path components and control characters from names", () => {
    expect(sanitizeSharedFileName("../../private\\report.pdf")).toBe("report.pdf");
    expect(sanitizeSharedFileName("  \u0000  ")).toBe("file");
  });

  it("rejects empty, oversized and excess files without discarding valid ones", () => {
    const files = [
      { name: "one.txt", size: 5 },
      { name: "empty", size: 0 },
      { name: "too-big", size: MAX_SHARED_FILE_BYTES + 1 },
      ...Array.from({ length: 8 }, (_, index) => ({ name: `f${index}.txt`, size: 5 }))
    ];
    const result = selectSharedFiles(files);
    expect(result.accepted).toHaveLength(8);
    expect(result.failed).toContain("empty");
    expect(result.failed).toContain("too-big");
    expect(result.failed).toContain("f7.txt");
  });

  it("enforces the aggregate limit across accepted files", () => {
    const result = selectSharedFiles([
      { name: "a", size: MAX_SHARED_FILE_BYTES },
      { name: "b", size: MAX_SHARED_FILE_BYTES },
      { name: "c", size: 1 }
    ]);
    expect(result.accepted.map(file => file.name)).toEqual(["a", "b"]);
    expect(result.failed).toEqual(["c"]);
  });
});
