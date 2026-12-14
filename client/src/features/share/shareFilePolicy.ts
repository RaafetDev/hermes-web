export const MAX_SHARED_FILE_COUNT = 8;
export const MAX_SHARED_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_SHARED_TOTAL_BYTES = 20 * 1024 * 1024;

export function sanitizeSharedFileName(value: string): string {
  const name = value
    .split(/[\\/]/)
    .at(-1)
    ?.split("").filter(character => { const code = character.charCodeAt(0); return code >= 32 && code !== 127; }).join("")
    .trim() ?? "";
  return name && name !== "." && name !== ".." ? name.slice(0, 240) : "file";
}

export interface SharedFileCandidate {
  name: string;
  size: number;
}

export interface SharedFileSelection<T extends SharedFileCandidate> {
  accepted: T[];
  failed: string[];
}

/** Enforces Android ShareStaging's 8-file, 10-MiB-per-file and 20-MiB-total bounds. */
export function selectSharedFiles<T extends SharedFileCandidate>(files: readonly T[]): SharedFileSelection<T> {
  const accepted: T[] = [];
  const failed: string[] = [];
  let remaining = MAX_SHARED_TOTAL_BYTES;
  for (const file of files) {
    const name = sanitizeSharedFileName(file.name);
    if (
      accepted.length >= MAX_SHARED_FILE_COUNT ||
      !Number.isSafeInteger(file.size) ||
      file.size <= 0 ||
      file.size > MAX_SHARED_FILE_BYTES ||
      file.size > remaining
    ) {
      failed.push(name);
      continue;
    }
    accepted.push(file);
    remaining -= file.size;
  }
  return { accepted, failed };
}
