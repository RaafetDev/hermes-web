export const MAX_PHOTO_SOURCE_BYTES = 50 * 1024 * 1024;
export const PHOTO_LONG_EDGE = 2048;
const SMALL_PHOTO_KEEP_BYTES = 256 * 1024;

export function canOptimizeImage(file: Pick<File, "type">): boolean {
  return new Set(["image/jpeg", "image/png", "image/heic", "image/heif"])
    .has(file.type.toLowerCase());
}

/** APNG's acTL chunk must appear before the first IDAT chunk. Malformed PNGs are preserved. */
export function isAnimatedPngBytes(buffer: ArrayBuffer): boolean {
  try {
    const bytes = new Uint8Array(buffer);
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 8 || signature.some((value, index) => bytes[index] !== value)) return true;
    const view = new DataView(buffer);
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset, false);
      const chunkEnd = offset + 12 + length;
      if (!Number.isSafeInteger(chunkEnd) || chunkEnd > bytes.length) return true;
      const type = String.fromCharCode(
        bytes[offset + 4] ?? 0,
        bytes[offset + 5] ?? 0,
        bytes[offset + 6] ?? 0,
        bytes[offset + 7] ?? 0
      );
      if (type === "acTL") return true;
      if (type === "IDAT" || type === "IEND") return false;
      offset = chunkEnd;
    }
    return true;
  } catch {
    return true;
  }
}

function imageOutputName(name: string, extension: "jpg" | "png"): string {
  const base = name.replace(/\.[^./\\]+$/, "");
  return `${base || "image"}.${extension}`;
}

/**
 * Mirrors Android ImageUploadPreparer: preserve original bytes for unsupported/animated,
 * small, corrupt, already-small, or non-beneficial images; optimize only eligible local photos.
 */
export async function prepareImageUpload(file: File, sendOriginal = false): Promise<File> {
  const mimeType = file.type.toLowerCase();
  if (sendOriginal || !canOptimizeImage(file) || file.size > MAX_PHOTO_SOURCE_BYTES) return file;
  if (file.size <= SMALL_PHOTO_KEEP_BYTES && (mimeType === "image/jpeg" || mimeType === "image/png")) {
    return file;
  }
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;

  if (mimeType === "image/png") {
    const bytes = await file.arrayBuffer();
    if (isAnimatedPngBytes(bytes)) return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (
      bitmap.width <= PHOTO_LONG_EDGE &&
      bitmap.height <= PHOTO_LONG_EDGE &&
      mimeType !== "image/heic" &&
      mimeType !== "image/heif"
    ) return file;

    const scale = Math.min(1, PHOTO_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: mimeType === "image/png" });
    if (!context || typeof canvas.toBlob !== "function") return file;
    context.drawImage(bitmap, 0, 0, width, height);

    const outputMime = mimeType === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, outputMime, outputMime === "image/jpeg" ? 0.85 : undefined);
    });
    if (!blob || blob.size >= file.size) return file;

    const extension = outputMime === "image/png" ? "png" : "jpg";
    return new File([blob], imageOutputName(file.name, extension), {
      type: outputMime,
      lastModified: file.lastModified
    });
  } catch {
    // Browser decoder/codec support differs by platform; retain the exact source bytes.
    return file;
  } finally {
    bitmap?.close();
  }
}
