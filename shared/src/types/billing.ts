export interface SubscriptionCurrent {
  tier_id?: string | null;
  tier_name?: string | null;
  monthly_credits?: string | null;
  credits_remaining?: string | null;
  cycle_ends_at?: string | null;
  pending_downgrade_tier_name?: string | null;
  pending_downgrade_at?: string | null;
  pending_downgrade_display?: string | null;
  cancel_at_period_end?: boolean | null;
  cancellation_effective_at?: string | null;
  cancellation_effective_display?: string | null;
}

export interface SubscriptionTier {
  tier_id?: string | null;
  name?: string | null;
  tier_order?: number | null;
  dollars_per_month_display?: string | null;
  monthly_credits?: string | null;
  is_current?: boolean | null;
  is_enabled?: boolean | null;
}

export interface SubscriptionStateResponse {
  ok?: boolean | null;
  logged_in?: boolean | null;
  is_admin?: boolean | null;
  can_change_plan?: boolean | null;
  org_name?: string | null;
  org_id?: string | null;
  role?: string | null;
  context?: string | null;
  current?: SubscriptionCurrent | null;
  tiers: SubscriptionTier[];
  portal_url?: string | null;
  error?: string | null;
}

export interface UsageBar {
  kind?: string | null;
  remaining_display?: string | null;
  total_display?: string | null;
  spent_display?: string | null;
  pct_used?: number | null;
  fill_fraction?: number | null;
}

export interface UsageBarsResponse {
  ok?: boolean | null;
  available?: boolean | null;
  status?: string | null;
  plan_name?: string | null;
  renews_at?: string | null;
  renews_display?: string | null;
  subscription_remaining_display?: string | null;
  topup_remaining_display?: string | null;
  total_spendable_display?: string | null;
  has_topup?: boolean | null;
  plan_bar?: UsageBar | null;
  topup_bar?: UsageBar | null;
}

export interface SubscriptionPreviewResponse {
  ok?: boolean | null;
  error?: string | null;
  message?: string | null;
  payload?: { error?: string | null; error_description?: string | null; actor?: string | null; code?: string | null; recovery?: string | null } | null;
  subscription_type_id?: string | null;
  subscription_type_name?: string | null;
  price?: string | null;
  currency?: string | null;
  interval?: string | null;
  proration_credit?: string | null;
  proration_charge?: string | null;
  summary?: string | null;
}

export interface SubscriptionChangeResponse {
  ok?: boolean | null;
  error?: string | null;
  status?: string | null;
  cancel_at_period_end?: boolean | null;
  message?: string | null;
}

export interface SubscriptionResumeResponse {
  ok?: boolean | null;
  error?: string | null;
  status?: string | null;
  message?: string | null;
}

export interface SubscriptionUpgradeResponse {
  ok?: boolean | null;
  error?: string | null;
  status?: string | null;
  requires_action?: boolean | null;
  recovery_url?: string | null;
  payment_failed?: boolean | null;
  idempotency_key?: string | null;
  message?: string | null;
  reason?: string | null;
  target_tier_name?: string | null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nullableBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeCurrent(value: unknown): SubscriptionCurrent | null {
  if (value == null) return null;
  const raw = record(value);
  return {
    tier_id: nullableString(raw.tier_id),
    tier_name: nullableString(raw.tier_name),
    monthly_credits: nullableString(raw.monthly_credits),
    credits_remaining: nullableString(raw.credits_remaining),
    cycle_ends_at: nullableString(raw.cycle_ends_at),
    pending_downgrade_tier_name: nullableString(raw.pending_downgrade_tier_name),
    pending_downgrade_at: nullableString(raw.pending_downgrade_at),
    pending_downgrade_display: nullableString(raw.pending_downgrade_display),
    cancel_at_period_end: nullableBoolean(raw.cancel_at_period_end),
    cancellation_effective_at: nullableString(raw.cancellation_effective_at),
    cancellation_effective_display: nullableString(raw.cancellation_effective_display)
  };
}

function normalizeTier(value: unknown): SubscriptionTier {
  const raw = record(value);
  return {
    tier_id: nullableString(raw.tier_id),
    name: nullableString(raw.name),
    tier_order: nullableNumber(raw.tier_order),
    dollars_per_month_display: nullableString(raw.dollars_per_month_display),
    monthly_credits: nullableString(raw.monthly_credits),
    is_current: nullableBoolean(raw.is_current),
    is_enabled: nullableBoolean(raw.is_enabled)
  };
}

function normalizeUsageBar(value: unknown): UsageBar | null {
  if (value == null) return null;
  const raw = record(value);
  return {
    kind: nullableString(raw.kind),
    remaining_display: nullableString(raw.remaining_display),
    total_display: nullableString(raw.total_display),
    spent_display: nullableString(raw.spent_display),
    pct_used: nullableNumber(raw.pct_used),
    fill_fraction: nullableNumber(raw.fill_fraction)
  };
}

export function normalizeSubscriptionState(value: unknown): SubscriptionStateResponse | null {
  if (value == null) return null;
  const raw = record(value);
  return {
    ok: nullableBoolean(raw.ok),
    logged_in: nullableBoolean(raw.logged_in),
    is_admin: nullableBoolean(raw.is_admin),
    can_change_plan: nullableBoolean(raw.can_change_plan),
    org_name: nullableString(raw.org_name),
    org_id: nullableString(raw.org_id),
    role: nullableString(raw.role),
    context: nullableString(raw.context),
    current: normalizeCurrent(raw.current),
    tiers: Array.isArray(raw.tiers) ? raw.tiers.map(normalizeTier) : [],
    portal_url: nullableString(raw.portal_url),
    error: nullableString(raw.error)
  };
}

export function normalizeUsageBars(value: unknown): UsageBarsResponse | null {
  if (value == null) return null;
  const raw = record(value);
  return {
    ok: nullableBoolean(raw.ok),
    available: nullableBoolean(raw.available),
    status: nullableString(raw.status),
    plan_name: nullableString(raw.plan_name),
    renews_at: nullableString(raw.renews_at),
    renews_display: nullableString(raw.renews_display),
    subscription_remaining_display: nullableString(raw.subscription_remaining_display),
    topup_remaining_display: nullableString(raw.topup_remaining_display),
    total_spendable_display: nullableString(raw.total_spendable_display),
    has_topup: nullableBoolean(raw.has_topup),
    plan_bar: normalizeUsageBar(raw.plan_bar),
    topup_bar: normalizeUsageBar(raw.topup_bar)
  };
}

/** Port of BillingPlanFormat.kt; tier IDs are opaque and must not be compared to "free". */
export function isPaidSubscription(current: SubscriptionCurrent, tiers: SubscriptionTier[] = []): boolean {
  if (current.tier_name?.trim().toLowerCase() === "free") return false;
  const tier = (current.tier_id ? tiers.find(item => item.tier_id === current.tier_id) : undefined)
    ?? tiers.find(item => item.is_current === true);
  const price = tier?.dollars_per_month_display?.replace(/[^0-9.]/g, "");
  const parsedPrice = price ? Number(price) : Number.NaN;
  if (Number.isFinite(parsedPrice)) return parsedPrice > 0;
  return Boolean((current.tier_id ?? current.tier_name)?.trim());
}

/** Format an ISO instant as a medium local date; malformed/blank dates are omitted. */
export function formatSubscriptionCycleEnd(iso?: string | null, locale?: string): string | null {
  if (!iso?.trim()) return null;
  const date = new Date(iso.trim());
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}
