import { readonly, ref } from "vue";
import {
  EMPTY_PROFILE_LOCK_POLICY,
  allowsProfileLockActiveProfile,
  allowsProfileLockDestination,
  type ProfileLockPolicy
} from "./profileLockPolicy";
import { loadProfileLockPolicy, saveProfileLockPolicy } from "./profileLockStore";

/** Shared, synchronously restored device-local profile-lock state for the app shell. */
const currentPolicy = ref<ProfileLockPolicy>(loadProfileLockPolicy());

export const profileLockPolicyState = readonly(currentPolicy);
export const profileLockEnabled = readonly({
  get value() { return currentPolicy.value.enabled; }
});

export function refreshProfileLockPolicy(): ProfileLockPolicy {
  currentPolicy.value = loadProfileLockPolicy();
  return currentPolicy.value;
}

export function commitProfileLockPolicy(next: ProfileLockPolicy): boolean {
  if (!saveProfileLockPolicy(next)) return false;
  currentPolicy.value = next;
  return true;
}

export function isProfileLockDestinationAllowed(destination: string): boolean {
  return allowsProfileLockDestination(currentPolicy.value.enabled, destination);
}

export function isProfileLockProfileAllowed(profileName: string | null): boolean {
  return allowsProfileLockActiveProfile(currentPolicy.value.enabled, currentPolicy.value.target, profileName);
}

export function resetProfileLockPolicyInMemory(): void {
  currentPolicy.value = { ...EMPTY_PROFILE_LOCK_POLICY };
}
