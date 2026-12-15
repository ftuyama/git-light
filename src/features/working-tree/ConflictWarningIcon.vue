<script setup lang="ts">
withDefaults(defineProps<{ size?: number | string }>(), { size: 12 })
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    class="shrink-0"
  >
    <path
      d="M10.4 3.9a1.9 1.9 0 0 1 3.2 0l7.7 13.4c.7 1.3-.2 2.9-1.6 2.9H4.3c-1.5 0-2.4-1.6-1.6-2.9L10.4 3.9Z"
    />
    <path
      d="M12 8.7v4.2"
      fill="none"
      stroke="#1c1508"
      stroke-width="2.2"
      stroke-linecap="round"
    />
    <circle cx="12" cy="16.5" r="1.2" fill="#1c1508" />
  </svg>
</template>
