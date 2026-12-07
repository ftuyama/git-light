<script setup lang="ts">
import { computed } from 'vue'
import { Globe } from '@lucide/vue'
import type { AppLocale } from '@/lib/locales'

/**
 * Flags drawn as inline SVG. Emoji flags are not used because Windows does not
 * ship a flag font and would render the regional-indicator letters instead.
 * `null` is the "follow the system" option, shown as a globe. Locales without
 * a dedicated flag (and languages without a single country) also fall back to
 * the globe.
 */
const props = defineProps<{ locale: AppLocale | null }>()

const FLAG_LOCALES = new Set<AppLocale>([
  'en',
  'pt-BR',
  'zh-CN',
  'es',
  'fr',
  'de',
  'ja',
  'it',
  'ko',
])

const hasFlag = computed(() => props.locale !== null && FLAG_LOCALES.has(props.locale))
</script>

<template>
  <span
    class="inline-flex h-4 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[2px] ring-1 ring-inset ring-black/10"
    aria-hidden="true"
  >
    <Globe v-if="locale === null || !hasFlag" :size="14" class="text-[var(--color-fg-muted)]" />
    <svg v-else viewBox="0 0 24 16" class="h-full w-full">
      <template v-if="locale === 'en'">
        <rect width="24" height="16" fill="#012169" />
        <path d="M0 0 24 16M24 0 0 16" stroke="#fff" stroke-width="3.2" />
        <path d="M0 0 24 16M24 0 0 16" stroke="#c8102e" stroke-width="1.6" />
        <path d="M12 0v16M0 8h24" stroke="#fff" stroke-width="5.4" />
        <path d="M12 0v16M0 8h24" stroke="#c8102e" stroke-width="3.2" />
      </template>
      <template v-else-if="locale === 'pt-BR'">
        <rect width="24" height="16" fill="#009c3b" />
        <path d="M12 2 22 8 12 14 2 8Z" fill="#ffdf00" />
        <circle cx="12" cy="8" r="3" fill="#002776" />
      </template>
      <template v-else-if="locale === 'zh-CN'">
        <rect width="24" height="16" fill="#ee1c25" />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#ffff00"
          transform="translate(4.5 5) scale(2.4)"
        />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#ffff00"
          transform="translate(9 2) scale(1)"
        />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#ffff00"
          transform="translate(10.5 4.5) scale(1)"
        />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#ffff00"
          transform="translate(10.5 7) scale(1)"
        />
      </template>
      <template v-else-if="locale === 'es'">
        <rect width="24" height="16" fill="#aa151b" />
        <rect y="4" width="24" height="8" fill="#f1bf00" />
      </template>
      <template v-else-if="locale === 'fr'">
        <rect width="8" height="16" fill="#0055a4" />
        <rect x="8" width="8" height="16" fill="#fff" />
        <rect x="16" width="8" height="16" fill="#ef4135" />
      </template>
      <template v-else-if="locale === 'de'">
        <rect width="24" height="5.34" fill="#000" />
        <rect y="5.34" width="24" height="5.33" fill="#dd0000" />
        <rect y="10.67" width="24" height="5.33" fill="#ffce00" />
      </template>
      <template v-else-if="locale === 'ja'">
        <rect width="24" height="16" fill="#fff" />
        <circle cx="12" cy="8" r="4.4" fill="#bc002d" />
      </template>
      <template v-else-if="locale === 'it'">
        <rect width="8" height="16" fill="#009246" />
        <rect x="8" width="8" height="16" fill="#fff" />
        <rect x="16" width="8" height="16" fill="#ce2b37" />
      </template>
      <template v-else-if="locale === 'ko'">
        <rect width="24" height="16" fill="#fff" />
        <circle cx="12" cy="8" r="3.4" fill="#cd2e3a" />
        <path d="M8.6 8a3.4 3.4 0 0 0 6.8 0Z" fill="#0047a0" />
        <g fill="#000">
          <rect x="3" y="3" width="3.4" height="1" transform="rotate(-45 4.7 3.5)" />
          <rect x="3" y="5" width="3.4" height="1" transform="rotate(-45 4.7 5.5)" />
          <rect x="3" y="7" width="3.4" height="1" transform="rotate(-45 4.7 7.5)" />
          <rect x="17.6" y="9" width="3.4" height="1" transform="rotate(-45 19.3 9.5)" />
          <rect x="17.6" y="11" width="3.4" height="1" transform="rotate(-45 19.3 11.5)" />
          <rect x="17.6" y="13" width="3.4" height="1" transform="rotate(-45 19.3 13.5)" />
        </g>
      </template>
    </svg>
  </span>
</template>
