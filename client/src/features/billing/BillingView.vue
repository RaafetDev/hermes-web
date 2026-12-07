<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import {
  formatSubscriptionCycleEnd,
  isPaidSubscription,
  type SubscriptionStateResponse,
  type UsageBarsResponse,
  type UsageBar
} from "@hermes-web/shared/types";
import { HermesBillingService } from "../../services/billing/billingService";
import { GatewayRpcError } from "../../services/gateway/gatewaySocket";

const props = defineProps<{ service: HermesBillingService }>();
const subscription = ref<SubscriptionStateResponse | null>(null);
const usage = ref<UsageBarsResponse | null>(null);
const loading = ref(false);
const actionInFlight = ref(false);
const featureUnavailable = ref(false);
const error = ref("");
const actionMessage = ref("");
let alive = true;
let generation = 0;

const current = computed(() => subscription.value?.current ?? null);
const paidPlan = computed(() => current.value ? isPaidSubscription(current.value, subscription.value?.tiers ?? []) : false);
const renewDate = computed(() => current.value ? formatSubscriptionCycleEnd(paidPlan.value ? current.value.cycle_ends_at : null) : null);

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Unknown billing error";
}

async function load(): Promise<void> {
  const requestGeneration = ++generation;
  loading.value = true;
  error.value = "";
  featureUnavailable.value = false;

  const subscriptionRequest = props.service.getSubscriptionState().then(value => {
    if (value?.ok === false) return { value, unavailable: true, error: value.error || "Billing unavailable" };
    return { value, unavailable: false, error: value ? "" : "No billing data returned" };
  }).catch(cause => ({
    value: null,
    unavailable: cause instanceof GatewayRpcError && cause.code === -32601,
    error: errorText(cause)
  }));

  const usageRequest = props.service.getUsageBars().then(value => ({
    value,
    error: value?.ok === false ? "Usage data unavailable" : ""
  })).catch(cause => ({
    value: null,
    error: cause instanceof GatewayRpcError && cause.code === -32601 ? "" : errorText(cause)
  }));

  const [subResult, usageResult] = await Promise.all([subscriptionRequest, usageRequest]);
  if (!alive || requestGeneration !== generation) return;
  subscription.value = subResult.value;
  usage.value = usageResult.value;
  featureUnavailable.value = subResult.unavailable;
  error.value = subResult.value === null ? (subResult.error || usageResult.error) : "";
  loading.value = false;
}

async function cancelSubscription(): Promise<void> {
  if (actionInFlight.value) return;
  actionInFlight.value = true;
  error.value = "";
  actionMessage.value = "";
  try {
    const result = await props.service.changeSubscription(null, true);
    if (result == null) {
      error.value = "No billing data returned";
      return;
    }
    if (result.ok === false) {
      error.value = result.error || result.message || "Plan change unavailable";
      return;
    }
    actionMessage.value = result.message || "Cancellation scheduled";
    await load();
  } catch (cause) {
    error.value = errorText(cause);
  } finally {
    actionInFlight.value = false;
  }
}

function barFraction(bar: UsageBar): number {
  const value = bar.fill_fraction ?? 0;
  return Math.max(0, Math.min(1, value));
}

function barSummary(bar: UsageBar): string {
  return bar.remaining_display || bar.total_display || "";
}

onMounted(() => void load());
onUnmounted(() => {
  alive = false;
  generation++;
});
</script>

<template>
  <section class="billing-page">
    <header class="billing-heading">
      <div><h1>Billing &amp; plan</h1><p class="muted">Subscription status and usage from the connected Hermes gateway.</p></div>
      <button class="control" type="button" :disabled="loading" @click="load">Refresh</button>
    </header>

    <div v-if="featureUnavailable" class="panel billing-state">
      <h2>Billing unavailable</h2><p class="muted">The connected gateway does not expose the subscription state method.</p>
      <button class="control" type="button" @click="load">Retry</button>
    </div>
    <div v-else-if="loading && !subscription && !usage" class="panel billing-state">Loading billing information…</div>
    <div v-else-if="error && !subscription && !usage" class="panel billing-state">
      <p>{{ error }}</p><button class="control" type="button" @click="load">Retry</button>
    </div>
    <div v-else class="billing-content">
      <article v-if="subscription?.logged_in === true && current" class="panel billing-plan-card">
        <span class="muted billing-eyebrow">Current plan</span>
        <h2>{{ current.tier_name || "Free plan" }}</h2>
        <p v-if="current.credits_remaining != null" class="muted">Credits remaining: {{ current.credits_remaining }}</p>
        <p v-if="renewDate" class="muted">Renews {{ renewDate }}</p>
        <p v-if="current.pending_downgrade_display" class="muted">{{ current.pending_downgrade_display }}</p>
        <p v-if="current.cancel_at_period_end && current.cancellation_effective_display" class="muted">Cancellation effective {{ current.cancellation_effective_display }}</p>
      </article>
      <article v-else-if="subscription" class="panel billing-plan-card">
        <span class="muted billing-eyebrow">Subscription</span>
        <h2>Free plan</h2>
        <p class="muted">{{ subscription.logged_in === true ? "No active plan" : "Login required" }}</p>
      </article>

      <div v-if="error" class="panel billing-message billing-error" role="alert">{{ error }}</div>
      <div v-if="actionMessage" class="panel billing-message" role="status">{{ actionMessage }}</div>

      <button
        v-if="subscription?.can_change_plan === true && current && paidPlan"
        class="control billing-cancel"
        type="button"
        :disabled="actionInFlight"
        @click="cancelSubscription"
      >{{ actionInFlight ? "Processing…" : "Cancel subscription" }}</button>

      <section v-if="usage?.available === true && (usage.plan_bar || usage.topup_bar)" class="billing-usage">
        <h2>Usage</h2>
        <article v-if="usage.plan_bar" class="panel billing-usage-card">
          <div><strong>Plan</strong><span>{{ barSummary(usage.plan_bar) }}</span></div>
          <progress max="1" :value="barFraction(usage.plan_bar)" />
        </article>
        <article v-if="usage.topup_bar" class="panel billing-usage-card">
          <div><strong>Top-up</strong><span>{{ barSummary(usage.topup_bar) }}</span></div>
          <progress max="1" :value="barFraction(usage.topup_bar)" />
        </article>
      </section>
    </div>
  </section>
</template>

<style scoped>
.billing-page, .billing-content, .billing-usage { display: grid; gap: 14px; }
.billing-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.billing-heading h1, .billing-heading p { margin: 0; }
.billing-heading p { margin-top: 6px; }
.billing-plan-card { padding: 18px; }
.billing-eyebrow { font-size: var(--md-sys-typescale-label-medium-font-size); }
.billing-plan-card h2 { margin: 6px 0; font-size: var(--md-sys-typescale-headline-small-font-size); }
.billing-plan-card p { margin: 5px 0 0; }
.billing-usage h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.billing-usage-card { padding: 14px; display: grid; gap: 10px; }
.billing-usage-card > div { display: flex; justify-content: space-between; gap: 10px; }
.billing-usage-card span { color: var(--md-sys-color-on-surface-variant); }
.billing-usage-card progress { width: 100%; height: 8px; accent-color: var(--md-sys-color-primary); }
.billing-state { display: grid; justify-items: center; gap: 8px; padding: 28px; text-align: center; }
.billing-state h2, .billing-state p { margin: 0; }
.billing-message { padding: 12px; }
.billing-error { color: var(--md-sys-color-on-error-container); background: var(--md-sys-color-error-container); }
.billing-cancel { width: fit-content; }
@media (max-width: 560px) { .billing-heading { flex-direction: column; } }
</style>
