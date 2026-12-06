<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { applyTheme } from "./themes/applyTheme";
import { themeOptions, resolveMode, type ThemeName, type ThemeMode } from "./themes/registry";

const storedTheme = localStorage.getItem("hermes-theme");
const storedMode = localStorage.getItem("hermes-mode");
const storedDirection = localStorage.getItem("hermes-direction");
const theme = ref<ThemeName>(themeOptions.some((item) => item.id === storedTheme) ? storedTheme as ThemeName : "default");
const mode = ref<ThemeMode>(storedMode === "light" || storedMode === "dark" ? storedMode : "system");
const direction = ref<"ltr" | "rtl">(storedDirection === "rtl" ? "rtl" : "ltr");
const systemDark = ref(window.matchMedia("(prefers-color-scheme: dark)").matches);
const resolvedMode = computed(() => resolveMode(mode.value, systemDark.value));
const currentThemeLabel = computed(() => themeOptions.find((item) => item.id === theme.value)?.label ?? "Default / Slate");
const media = window.matchMedia("(prefers-color-scheme: dark)");
const updateSystemMode = (event: MediaQueryListEvent) => { systemDark.value = event.matches; };

watch([theme, resolvedMode], ([nextTheme, nextMode]) => {
  applyTheme(nextTheme, nextMode);
  localStorage.setItem("hermes-theme", nextTheme);
  localStorage.setItem("hermes-mode", mode.value);
}, { immediate: true });
watch(direction, (value) => {
  document.documentElement.dir = value;
  localStorage.setItem("hermes-direction", value);
}, { immediate: true });

onMounted(() => media.addEventListener("change", updateSystemMode));
onUnmounted(() => media.removeEventListener("change", updateSystemMode));
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">H</span><span>Hermes Web</span></div>
      <div class="sidebar-caption">Project</div>
      <p class="muted" style="padding-inline: 10px; font-size: 12px;">Full web port of the Hermes Mobile client.</p>
      <div class="sidebar-caption">Port status</div>
      <p class="muted" style="padding-inline: 10px; font-size: 12px;">Source analysis and feature migration are in progress.</p>
    </aside>

    <main class="main-area">
      <header class="topbar">
        <div class="topbar-title">Overview</div>
        <div class="control-row">
          <span class="muted"><span class="status-dot"></span>Not connected</span>
        </div>
      </header>

      <div class="content">
        <section class="page-intro">
          <h1>Hermes Mobile, on the web.</h1>
          <div class="muted">A source-faithful web port. The upstream protocol and feature contracts are being mapped before live connection features are enabled.</div>
        </section>

        <section class="grid-two">
          <article class="panel">
            <h2>Appearance</h2>
            <p class="muted">Presets and semantic colors are extracted from the upstream Android theme implementation.</p>
            <div class="control-row" style="margin-top: 16px;">
              <label for="theme-select">Theme</label>
              <select id="theme-select" class="control" v-model="theme">
                <option v-for="item in themeOptions" :key="item.id" :value="item.id">{{ item.label }}</option>
              </select>
            </div>
            <div class="control-row" style="margin-top: 12px;">
              <label for="mode-select">Color mode</label>
              <select id="mode-select" class="control" v-model="mode">
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
            <div class="control-row" style="margin-top: 12px;">
              <label for="direction-select">Direction</label>
              <select id="direction-select" class="control" v-model="direction">
                <option value="ltr">Left to right</option>
                <option value="rtl">Right to left</option>
              </select>
            </div>
            <p class="muted" style="margin: 14px 0 0;">Active: {{ currentThemeLabel }} · {{ resolvedMode }}</p>
          </article>

          <article class="panel">
            <h2>Connection</h2>
            <p><span class="status-dot"></span><strong>Not connected</strong></p>
            <p class="muted">The REST and WebSocket authentication paths are still being ported. No demo data or simulated backend responses are shown.</p>
            <p class="muted">Upstream baseline: <code>d6ebc909</code> · Hermes Mobile 4.5.1</p>
          </article>
        </section>

        <section class="panel" style="margin-top: 16px;">
          <h2>Porting progress</h2>
          <p class="muted">The initial source inventory, feature parity matrix, architecture notes, protocol findings and theme registry have been committed. Feature screens remain unavailable until their real API and gateway behavior is implemented.</p>
          <div class="control-row">
            <span class="control">Source baseline pinned</span>
            <span class="control">7 theme presets loaded</span>
            <span class="control">REST/RPC mapping in progress</span>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
