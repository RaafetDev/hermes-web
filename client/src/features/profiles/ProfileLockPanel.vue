<script setup lang="ts">
import { computed, ref } from "vue";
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

const props = defineProps<{ activeProfile: string; serverUrl: string }>();
const pin = ref("");
const confirmation = ref("");
const busy = ref(false);
const message = ref("");
const policy = computed(() => profileLockPolicyState.value);
const unreadable = computed(() => policy.value.enabled && !policy.value.target);

async function enableLock(): Promise<void> {
  message.value = "";
  if (!isValidProfileLockPin(pin.value)) {
    message.value = "Use a PIN containing 4 to 8 digits.";
    return;
  }
  if (pin.value !== confirmation.value) {
    message.value = "The PIN entries do not match.";
    return;
  }
  busy.value = true;
  try {
    const next = await createProfileLockPolicy(
      { connectionProfileId: null, connectionEndpoint: props.serverUrl, profileName: props.activeProfile },
      pin.value
    );
    if (!commitProfileLockPolicy(next)) {
      message.value = "Could not safely save the lock. It was not enabled.";
      return;
    }
    pin.value = "";
    confirmation.value = "";
    message.value = "Profile lock enabled.";
  } catch (error) {
    message.value = error instanceof Error ? error.message : "Could not create the profile lock.";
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
        message.value = "Could not save the attempt state. The lock remains active.";
      } else if (result.result.kind === "wrong-pin") {
        message.value = `Incorrect PIN. ${result.result.attemptsLeft} attempt(s) remain.`;
      } else {
        message.value = "Too many attempts. Wait 30 seconds before trying again.";
      }
      pin.value = "";
      return;
    }
    if (result.result.kind !== "unlocked") {
      pin.value = "";
      message.value = "The lock policy could not be verified. The app remains restricted.";
      return;
    }
    if (!commitProfileLockPolicy(result.nextPolicy)) {
      pin.value = "";
      message.value = "Could not save the unlock. The lock remains active.";
      return;
    }
    pin.value = "";
    message.value = "Profile lock disabled.";
  } catch (error) {
    pin.value = "";
    message.value = error instanceof Error
      ? error.message
      : "The lock could not be verified. The app remains restricted.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <article class="panel profile-lock-panel">
    <h2>Profile lock</h2>
    <template v-if="unreadable">
      <p class="muted" role="alert">The saved lock policy is unreadable. Access remains restricted; clearing this browser's site data is required for recovery.</p>
    </template>
    <template v-else-if="policy.enabled">
      <p class="muted">This browser is locked to profile <strong>{{ policy.target?.profileName }}</strong>.</p>
      <label for="profile-lock-unlock-pin">PIN</label>
      <input id="profile-lock-unlock-pin" v-model="pin" class="control" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" :disabled="busy" />
      <button class="primary-button" type="button" :disabled="busy || !pin" @click="disableLock">Unlock profile</button>
    </template>
    <template v-else>
      <p class="muted">Restrict this browser to the currently active Hermes profile.</p>
      <label for="profile-lock-pin">PIN (4–8 digits)</label>
      <input id="profile-lock-pin" v-model="pin" class="control" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" :disabled="busy" />
      <label for="profile-lock-confirm">Confirm PIN</label>
      <input id="profile-lock-confirm" v-model="confirmation" class="control" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" :disabled="busy" />
      <button class="button" type="button" :disabled="busy || !pin || !confirmation" @click="enableLock">Lock to {{ activeProfile }}</button>
    </template>
    <p v-if="message" class="muted" role="status">{{ message }}</p>
    <p class="muted">Device-local restriction only; it is not server-side authorization and cannot protect against same-origin script compromise.</p>
  </article>
</template>
