export interface PairingItem {
  platform: string;
  request_id?: string | null;
  user_id?: string | null;
  user_name?: string | null;
  age_minutes?: number | null;
}

export interface PairingResponse {
  pending: PairingItem[];
  approved: PairingItem[];
}

export interface PairingApproveRequest {
  platform: string;
  request_id?: string | null;
  code?: string | null;
  profile?: string | null;
}

export interface PairingRevokeRequest {
  platform: string;
  user_id: string;
  profile?: string | null;
}

function pairingRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function pairingItems(value: unknown): PairingItem[] {
  return Array.isArray(value) ? value.map(item => ({
    platform: "",
    ...pairingRecord(item)
  }) as PairingItem) : [];
}

export function normalizePairingResponse(value: unknown): PairingResponse {
  const raw = pairingRecord(value);
  return {
    pending: pairingItems(raw.pending),
    approved: pairingItems(raw.approved)
  };
}

export function pairingItemKey(item: PairingItem): string {
  return item.platform + "_" + (item.request_id ?? item.user_id ?? "");
}

export function formatPairingAge(ageMinutes: number): string {
  return ageMinutes < 60
    ? ageMinutes + "m ago"
    : Math.floor(ageMinutes / 60) + "h " + (ageMinutes % 60) + "m ago";
}
