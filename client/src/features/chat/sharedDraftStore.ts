export interface SharedDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SHARED_COMPOSER_DRAFT_KEY = "hermes-web:shared-composer-draft:v1";

export function readSharedComposerDraft(storage: SharedDraftStorage | null): string | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(SHARED_COMPOSER_DRAFT_KEY);
    return value?.trim() ? value : null;
  } catch {
    return null;
  }
}

export function writeSharedComposerDraft(storage: SharedDraftStorage | null, value: string): boolean {
  if (!storage || !value.trim()) return false;
  try {
    storage.setItem(SHARED_COMPOSER_DRAFT_KEY, value);
    return true;
  } catch {
    return false;
  }
}

export function clearSharedComposerDraft(storage: SharedDraftStorage | null): void {
  if (!storage) return;
  try {
    storage.removeItem(SHARED_COMPOSER_DRAFT_KEY);
  } catch {
    // Storage can be disabled or unavailable in private browsing contexts.
  }
}
