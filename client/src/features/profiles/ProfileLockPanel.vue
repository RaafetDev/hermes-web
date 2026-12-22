<script setup lang="ts">
import { computed, ref } from "vue";
import { getShellMessage, type ShellLocale } from "../../i18n/shellLocale";
import {
  createProfileLockPolicy,
  isValidProfileLockPin,
  verifyProfileLockPin,
  type ProfileLockPolicy
} from "../../services/profiles/profileLockPolicy";
import {
  commitProfileLockPolicy,
  profileLockPolicyState
} from "../../services/profiles/profileLockRuntime";

const props = defineProps<{ activeProfile: string; serverUrl: string; locale?: ShellLocale }>();
function t(key: Parameters<typeof getShellMessage>[1]): string { return getShellMessage(props.locale ?? "en", key); }
const pin = ref("");
const confirmation = ref("");
const busy = ref(false);
const message = ref("");
const policy = computed(() => profileLockPolicyState.value);
const unreadable = computed(() => policy.value.enabled && !policy.value.target);

async function enableLock(): Promise<void> {
  message.value = "";
  if (!isValidProfileLockPin(pin.value)) {
    message.value = t("pinLengthError");
    return;
  }
  if (pin.value !== confirmation.value) {
    message.value = t("pinMismatch");
    return;
  }
  busy.value = true;
  try {
    const next = await createProfileLockPolicy(
      { connectionProfileId: null, connectionEndpoint: props.serverUrl, profileName: props.activeProfile },
      pin.value
    );
    if (!commitProfileLockPolicy(next)) {
      message.value = t("lockSaveFailed");
      return;
    }
    pin.value = "";
    confirmation.value = "";
    message.value = t("lockEnabled");
  } catch (error) {
    message.value = error instanceof Error ? error.message : t("lockCreateFailed");
  } finally {
    busy.value = false;
  }
}

async function disableLock(): Promise<void> {
  message.value = "";
  busy.value = true;
  try {
    const result = await verifyProfileLockPin(policy.value as ProfileLockPolicy, pin.value);
    if (result.result.kind === "wrong-pin" || result.result.kind === "cooling-down") {
      if (!commitProfileLockPolicy(result.nextPolicy)) {
        message.value = t("lockAttemptSaveFailed");
      } else if (result.result.kind === "wrong-pin") {
        message.value = `${t("incorrectPin")} ${result.result.attemptsLeft} ${t("attemptsRemain")}`;
      } else {
        message.value = t("lockCooldown");
      }
      pin.value = "";
      return;
    }
    if (result.result.kind !== "unlocked") {
      pin.value = "";
      message.value = t("lockPolicyInvalid");
      return;
    }
    if (!commitProfileLockPolicy(result.nextPolicy)) {
      pin.value = "";
      message.value = t("unlockSaveFailed");
      return;
    }
    pin.value = "";
    message.value = t("lockDisabled");
  } catch (error) {
    pin.value = "";
    message.value = error instanceof Error
      ? error.message
      : t("lockVerifyFailed");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <article class="panel profile-lock-panel">
    <h2>{{ t("profileLock") }}</h2>
    <template v-if="unreadable">
      <p class="muted" role="alert">{{ t("lockUnreadable") }}</p>
    </template>
    <template v-else-if="policy.enabled">
      <p class="muted">{{ t("browserLockedTo") }} <strong>{{ policy.target?.profileName }}</strong>.</p>
      <label for="profile-lock-unlock-pin">{{ t("pin") }}</label>
      <input id="profile-lock-unlock-pin" v-model="pin" class="control" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" :disabled="busy" />
      <button class="primary-button" type="button" :disabled="busy || !pin" @click="disableLock">{{ t("unlockProfile") }}</button>
    </template>
    <template v-else>
      <p class="muted">{{ t("restrictProfile") }}</p>
      <label for="profile-lock-pin">{{ t("pinDigits") }}</label>
      <input id="profile-lock-pin" v-model="pin" class="control" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" :disabled="busy" />
      <label for="profile-lock-confirm">{{ t("confirmPin") }}</label>
      <input id="profile-lock-confirm" v-model="confirmation" class="control" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" :disabled="busy" />
      <button class="button" type="button" :disabled="busy || !pin || !confirmation" @click="enableLock">{{ t("lockTo") }} {{ activeProfile }}</button>
    </template>
    <p v-if="message" class="muted" role="status">{{ message }}</p>
    <p class="muted">{{ t("deviceLocalLockWarning") }}</p>
  </article>
</template>
