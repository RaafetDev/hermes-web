import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canOptimizeImage,
  isAnimatedPngBytes,
  prepareImageUpload
} from "./imageUploadPreparation";

function pngChunk(type: string, data = new Uint8Array()): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length, false);
  for (let index = 0; index < 4; index += 1) bytes[4 + index] = type.charCodeAt(index);
  bytes.set(data, 8);
  return bytes;
}

function pngBytes(types: string[], padding = 0): ArrayBuffer {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = types.map((type) => pngChunk(type, type === "tEXt" ? new Uint8Array(padding) : undefined));
  const size = signature.length + chunks.reduce((total, chunk) => total + chunk.length, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  result.set(signature, offset);
  offset += signature.length;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result.buffer;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("imageUploadPreparation", () => {
  it("matches the upstream optimization allowlist and excludes animated/other formats", () => {
    for (const type of ["image/jpeg", "image/png", "image/heic", "image/heif"]) {
      expect(canOptimizeImage({ type })).toBe(true);
    }
    for (const type of ["image/gif", "image/webp", "image/avif", "application/pdf"]) {
      expect(canOptimizeImage({ type })).toBe(false);
    }
  });

  it("detects APNG and preserves malformed PNG structures", () => {
    expect(isAnimatedPngBytes(pngBytes(["IHDR", "acTL", "IDAT"]))).toBe(true);
    expect(isAnimatedPngBytes(pngBytes(["IHDR", "IDAT", "IEND"]))).toBe(false);
    expect(isAnimatedPngBytes(new Uint8Array([1, 2, 3]).buffer)).toBe(true);
    expect(isAnimatedPngBytes(pngBytes(["IHDR", "tEXt", "IDAT"], 400))).toBe(false);
  });

  it("keeps small JPEG/PNG files byte-for-byte intact", async () => {
    const jpeg = new File(["small"], "small.jpeg", { type: "image/jpeg", lastModified: 1234 });
    const png = new File(["small"], "small.png", { type: "image/png", lastModified: 1234 });
    await expect(prepareImageUpload(jpeg)).resolves.toBe(jpeg);
    await expect(prepareImageUpload(png)).resolves.toBe(png);
  });

  it("does not optimize when the user explicitly selects Send original", async () => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    const file = new File([new Uint8Array(400_000)], "camera.jpeg", { type: "image/jpeg" });
    await expect(prepareImageUpload(file, true)).resolves.toBe(file);
    expect(decode).not.toHaveBeenCalled();
  });

  it("resizes and recompresses a large JPEG, applying the EXIF-aware browser decode", async () => {
    const bitmap = { width: 4000, height: 2000, close: vi.fn() };
    const decode = vi.fn().mockResolvedValue(bitmap);
    vi.stubGlobal("createImageBitmap", decode);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
      this: HTMLCanvasElement,
      callback,
      type
    ) {
      expect(this.width).toBe(2048);
      expect(this.height).toBe(1024);
      callback(new Blob([new Uint8Array(100_000)], { type: type || "image/jpeg" }));
    });

    const original = new File([new Uint8Array(600_000)], "camera.jpeg", {
      type: "image/jpeg",
      lastModified: 1234
    });
    const prepared = await prepareImageUpload(original);

    expect(decode).toHaveBeenCalledWith(original, { imageOrientation: "from-image" });
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2048, 1024);
    expect(prepared).not.toBe(original);
    expect(prepared.name).toBe("camera.jpg");
    expect(prepared.type).toBe("image/jpeg");
    expect(prepared.size).toBe(100_000);
    expect(prepared.lastModified).toBe(1234);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("preserves APNG instead of flattening its animation", async () => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    const animated = new File([pngBytes(["IHDR", "acTL", "IDAT"], 300_000)], "motion.png", {
      type: "image/png"
    });
    await expect(prepareImageUpload(animated)).resolves.toBe(animated);
    expect(decode).not.toHaveBeenCalled();
  });

  it("falls back to original bytes when browser decoding is unavailable", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("unsupported codec")));
    const file = new File([new Uint8Array(400_000)], "photo.heic", { type: "image/heic" });
    await expect(prepareImageUpload(file)).resolves.toBe(file);
  });

  it("does not replace an original when recompression is not smaller", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({
      width: 4000,
      height: 2000,
      close: vi.fn()
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn()
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (callback, type) {
      callback(new Blob([new Uint8Array(600_000)], { type: type || "image/jpeg" }));
    });
    const file = new File([new Uint8Array(500_000)], "photo.jpg", { type: "image/jpeg" });
    await expect(prepareImageUpload(file)).resolves.toBe(file);
  });
});
