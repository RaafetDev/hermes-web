<script setup lang="ts">
import { neurologyIconPath, neurologyIconTransform, neurologyIconViewBox } from "../icons/neurology";

withDefaults(defineProps<{ size?: number | string; title?: string }>(), {
  size: 24,
  title: "Neurology"
});
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    :viewBox="neurologyIconViewBox"
    fill="none"
    role="img"
    :aria-label="title"
    focusable="false"
  >
    <g :transform="neurologyIconTransform">
      <path :d="neurologyIconPath" fill="currentColor" />
    </g>
  </svg>
</template>
