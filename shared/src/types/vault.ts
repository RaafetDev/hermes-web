export interface VaultSource {
  name: string; display_name: string; enabled: boolean; needs_unlock: boolean; unlocked: boolean; installed: boolean;
}
export interface VaultItem {
  id: string; backend: string; kind: string; label: string; origin?: string | null;
  created_at?: string | null; identifier_type?: string | null; identifier?: string | null; has_otp: boolean;
}
export interface VaultSourcesResponse { sources: VaultSource[]; }
export interface VaultItemsResponse { items: VaultItem[]; }
export interface VaultSourceSetResponse { name?: string | null; enabled?: boolean | null; }
export interface VaultUnlockResponse { name?: string | null; unlocked?: boolean | null; }
export interface VaultLockResponse { locked?: boolean | null; }
