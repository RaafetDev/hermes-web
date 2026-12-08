<script setup lang="ts">
import { computed, ref } from "vue";
import { BrowserNotificationService } from "../../services/notifications/notificationService";

const props = defineProps<{ service: BrowserNotificationService }>();
const preferences = ref(props.service.getPreferences());
const permission = ref(props.service.permission);
const requesting = ref(false);
const permissionLabel = computed(() => permission.value === "unsupported"
  ? "Not supported by this browser"
  : permission.value === "granted" ? "Allowed" : permission.value === "denied" ? "Blocked in browser settings" : "Not requested");

function updateEnabled(value: boolean): void {
  preferences.value = props.service.setNotifySessionCompletions(value);
}
async function enableNotifications(): Promise<void> {
  if (requesting.value) return;
  requesting.value = true;
  try { permission.value = await props.service.requestPermission(); }
  finally { requesting.value = false; }
}
</script>

<template>
  <details class="notification-settings">
    <summary aria-label="Notification settings"><span class="notification-settings-icon">♢</span><span>Notifications</span></summary>
    <section class="notification-settings-panel" aria-label="Notification preferences">
      <div class="notification-settings-heading">
        <strong>Browser notifications</strong>
        <span class="notification-permission">{{ permissionLabel }}</span>
      </div>
      <label class="notification-setting-row">
        <span><strong>Session completions</strong><small>Notify when an assistant reply completes while this tab is hidden</small></span>
        <input type="checkbox" :checked="preferences.notifySessionCompletions" :disabled="permission === 'unsupported'" @change="updateEnabled(($event.target as HTMLInputElement).checked)" />
      </label>
      <button v-if="permission !== 'granted' && permission !== 'unsupported'" class="control" type="button" :disabled="requesting || permission === 'denied'" @click="enableNotifications">{{ requesting ? "Requesting…" : "Allow browser notifications" }}</button>
      <p class="notification-limitation">Web notifications work only while this browser tab remains open and connected. Delivery after the tab closes or the browser suspends it is not supported yet.</p>
    </section>
  </details>
</template>

<style scoped>
.notification-settings { position: relative; }
.notification-settings summary { display: flex; align-items: center; gap: 7px; cursor: pointer; list-style: none; padding: 8px 10px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; color: var(--md-sys-color-on-surface); font-size: 13px; }
.notification-settings summary::-webkit-details-marker { display: none; }
.notification-settings-icon { color: var(--md-sys-color-primary); font-size: 17px; }
.notification-settings-panel { position: absolute; z-index: 30; top: calc(100% + 8px); right: 0; width: min(340px, calc(100vw - 32px)); display: grid; gap: 14px; padding: 16px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 18px; background: var(--md-sys-color-surface-container); box-shadow: 0 12px 36px rgb(0 0 0 / 18%); }
.notification-settings-heading { display: flex; flex-direction: column; gap: 4px; }
.notification-permission, .notification-limitation, .notification-setting-row small { color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.notification-setting-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
.notification-setting-row span { display: grid; gap: 4px; }
.notification-setting-row input { width: 18px; height: 18px; accent-color: var(--md-sys-color-primary); }
.notification-limitation { margin: 0; line-height: 1.45; }
</style>
