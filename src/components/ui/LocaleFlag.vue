<script setup lang="ts">
import { Globe } from '@lucide/vue'
import type { AppLocale } from '@/lib/locales'

/**
 * Flags drawn as inline SVG. Emoji flags are not used because Windows does not
 * ship a flag font and would render the regional-indicator letters instead.
 * `null` is the "follow the system" option, shown as a globe. Every shipped
 * locale has its own flag below; a test keeps this list in sync with
 * `APP_LOCALES`.
 */
defineProps<{ locale: AppLocale | null }>()
</script>

<template>
  <span
    class="inline-flex h-4 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[2px] ring-1 ring-inset ring-black/10"
    aria-hidden="true"
  >
    <Globe v-if="locale === null" :size="14" class="text-[var(--color-fg-muted)]" />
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
      <template v-else-if="locale === 'ru'">
        <rect width="24" height="5.34" fill="#fff" />
        <rect y="5.34" width="24" height="5.33" fill="#0039a6" />
        <rect y="10.67" width="24" height="5.33" fill="#d52b1e" />
      </template>
      <template v-else-if="locale === 'tr'">
        <rect width="24" height="16" fill="#e30a17" />
        <circle cx="9" cy="8" r="4" fill="#fff" />
        <circle cx="10.4" cy="8" r="3.2" fill="#e30a17" />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#fff"
          transform="translate(15 8) scale(1.8)"
        />
      </template>
      <template v-else-if="locale === 'pl'">
        <rect width="24" height="8" fill="#fff" />
        <rect y="8" width="24" height="8" fill="#dc143c" />
      </template>
      <template v-else-if="locale === 'nl'">
        <rect width="24" height="5.34" fill="#ae1c28" />
        <rect y="5.34" width="24" height="5.33" fill="#fff" />
        <rect y="10.67" width="24" height="5.33" fill="#21468b" />
      </template>
      <template v-else-if="locale === 'id'">
        <rect width="24" height="8" fill="#ce1126" />
        <rect y="8" width="24" height="8" fill="#fff" />
      </template>
      <template v-else-if="locale === 'vi'">
        <rect width="24" height="16" fill="#da251d" />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#ff0"
          transform="translate(12 8) scale(3.4)"
        />
      </template>
      <template v-else-if="locale === 'zh-TW'">
        <rect width="24" height="16" fill="#fe0000" />
        <rect width="12" height="8" fill="#000095" />
        <circle cx="6" cy="4" r="2.2" fill="#fff" />
        <g stroke="#fff" stroke-width="0.6" stroke-linecap="round">
          <path d="M6 1.2v1M6 5.8v1M3.2 4h1M7.8 4h1" />
          <path d="M4 2l0.7 0.7M7.3 5.3l0.7 0.7M4 6l0.7-0.7M7.3 2.7l0.7-0.7" />
        </g>
      </template>
      <template v-else-if="locale === 'uk'">
        <rect width="24" height="8" fill="#0057b7" />
        <rect y="8" width="24" height="8" fill="#ffd700" />
      </template>
      <template v-else-if="locale === 'cs'">
        <rect width="24" height="8" fill="#fff" />
        <rect y="8" width="24" height="8" fill="#d7141a" />
        <path d="M0 0 12 8 0 16Z" fill="#11457e" />
      </template>
      <template v-else-if="locale === 'sv'">
        <rect width="24" height="16" fill="#006aa7" />
        <rect x="7.5" width="3" height="16" fill="#fecc00" />
        <rect y="6.5" width="24" height="3" fill="#fecc00" />
      </template>
      <template v-else-if="locale === 'ar'">
        <rect width="24" height="16" fill="#006c35" />
        <path d="M5 6h14M5 8h10M5 10h13" stroke="#fff" stroke-width="1.1" stroke-linecap="round" />
        <path d="M4 12.5h16" stroke="#fff" stroke-width="1" stroke-linecap="round" />
      </template>
      <template v-else-if="locale === 'hi'">
        <rect width="24" height="5.34" fill="#ff9933" />
        <rect y="5.34" width="24" height="5.33" fill="#fff" />
        <rect y="10.67" width="24" height="5.33" fill="#138808" />
        <circle cx="12" cy="8" r="2.2" fill="none" stroke="#000080" stroke-width="0.7" />
        <circle cx="12" cy="8" r="0.5" fill="#000080" />
      </template>
      <template v-else-if="locale === 'pt-PT'">
        <rect width="9.6" height="16" fill="#046a38" />
        <rect x="9.6" width="14.4" height="16" fill="#da291c" />
        <circle cx="9.6" cy="8" r="3.4" fill="none" stroke="#ffd100" stroke-width="0.9" />
        <circle cx="9.6" cy="8" r="1.7" fill="#ffd100" />
        <path d="M8.5 7.2h2.2v1.6H8.5Z" fill="#fff" />
        <path d="M8.9 7.6h1.4v1.2H8.9Z" fill="#da291c" />
      </template>
      <template v-else-if="locale === 'fa'">
        <rect width="24" height="5.34" fill="#239f40" />
        <rect y="5.34" width="24" height="5.33" fill="#fff" />
        <rect y="10.67" width="24" height="5.33" fill="#da0000" />
        <path
          d="M12 6.2c.5.6.9 1.2.9 1.9 0 .5-.3.9-.9.9s-.9-.4-.9-.9c0-.7.4-1.3.9-1.9ZM10.5 7.6c.5.3.9.8 1 1.4.1.4-.1.8-.5.9-.4.1-.8-.2-.9-.7-.1-.5.1-1.1.4-1.6ZM13.5 7.6c-.5.3-.9.8-1 1.4-.1.4.1.8.5.9.4.1.8-.2.9-.7.1-.5-.1-1.1-.4-1.6Z"
          fill="#da0000"
        />
      </template>
      <template v-else-if="locale === 'he'">
        <rect width="24" height="16" fill="#fff" />
        <rect y="2.2" width="24" height="1.6" fill="#0038b8" />
        <rect y="12.2" width="24" height="1.6" fill="#0038b8" />
        <path
          d="M12 4.7 15 10H9ZM12 11.3 9 6h6Z"
          fill="none"
          stroke="#0038b8"
          stroke-width="0.8"
        />
      </template>
      <template v-else-if="locale === 'th'">
        <rect width="24" height="16" fill="#a51931" />
        <rect y="2.67" width="24" height="2.66" fill="#f4f5f8" />
        <rect y="5.33" width="24" height="5.34" fill="#2d2a4a" />
        <rect y="10.67" width="24" height="2.66" fill="#f4f5f8" />
      </template>
      <template v-else-if="locale === 'el'">
        <rect width="24" height="16" fill="#0d5eaf" />
        <g fill="#fff">
          <rect y="1.78" width="24" height="1.78" />
          <rect y="5.33" width="24" height="1.78" />
          <rect y="8.89" width="24" height="1.78" />
          <rect y="12.44" width="24" height="1.78" />
        </g>
        <rect width="9.6" height="8" fill="#0d5eaf" />
        <path d="M4.1 0h1.4v8H4.1ZM0 3.3h9.6v1.4H0Z" fill="#fff" />
      </template>
      <template v-else-if="locale === 'ro'">
        <rect width="8" height="16" fill="#002b7f" />
        <rect x="8" width="8" height="16" fill="#fcd116" />
        <rect x="16" width="8" height="16" fill="#ce1126" />
      </template>
      <template v-else-if="locale === 'hu'">
        <rect width="24" height="5.34" fill="#ce2939" />
        <rect y="5.34" width="24" height="5.33" fill="#fff" />
        <rect y="10.67" width="24" height="5.33" fill="#477050" />
      </template>
      <template v-else-if="locale === 'da'">
        <rect width="24" height="16" fill="#c8102e" />
        <rect x="7" width="3" height="16" fill="#fff" />
        <rect y="6.5" width="24" height="3" fill="#fff" />
      </template>
      <template v-else-if="locale === 'fi'">
        <rect width="24" height="16" fill="#fff" />
        <rect x="7" width="3" height="16" fill="#003580" />
        <rect y="6.5" width="24" height="3" fill="#003580" />
      </template>
      <template v-else-if="locale === 'nb'">
        <rect width="24" height="16" fill="#ba0c2f" />
        <rect x="6.5" width="5" height="16" fill="#fff" />
        <rect y="5.5" width="24" height="5" fill="#fff" />
        <rect x="7.7" width="2.6" height="16" fill="#00205b" />
        <rect y="6.7" width="24" height="2.6" fill="#00205b" />
      </template>
      <template v-else-if="locale === 'bg'">
        <rect width="24" height="5.34" fill="#fff" />
        <rect y="5.34" width="24" height="5.33" fill="#00966e" />
        <rect y="10.67" width="24" height="5.33" fill="#d62612" />
      </template>
      <template v-else-if="locale === 'ca'">
        <rect width="24" height="16" fill="#fcdd09" />
        <g fill="#da121a">
          <rect y="1.78" width="24" height="1.78" />
          <rect y="5.33" width="24" height="1.78" />
          <rect y="8.89" width="24" height="1.78" />
          <rect y="12.44" width="24" height="1.78" />
        </g>
      </template>
      <template v-else-if="locale === 'hr'">
        <rect width="24" height="5.34" fill="#ff0000" />
        <rect y="5.34" width="24" height="5.33" fill="#fff" />
        <rect y="10.67" width="24" height="5.33" fill="#171796" />
        <rect x="9" y="3.6" width="6" height="7.2" fill="#fff" />
        <g fill="#ff0000">
          <rect x="9" y="3.6" width="1.5" height="1.8" />
          <rect x="12" y="3.6" width="1.5" height="1.8" />
          <rect x="10.5" y="5.4" width="1.5" height="1.8" />
          <rect x="13.5" y="5.4" width="1.5" height="1.8" />
          <rect x="9" y="7.2" width="1.5" height="1.8" />
          <rect x="12" y="7.2" width="1.5" height="1.8" />
          <rect x="10.5" y="9" width="1.5" height="1.8" />
          <rect x="13.5" y="9" width="1.5" height="1.8" />
        </g>
      </template>
      <template v-else-if="locale === 'sr'">
        <rect width="24" height="5.34" fill="#c6363c" />
        <rect y="5.34" width="24" height="5.33" fill="#0c4076" />
        <rect y="10.67" width="24" height="5.33" fill="#fff" />
        <path d="M8.2 4.2h3.6v3.6c0 1.6-1.8 2.6-1.8 2.6s-1.8-1-1.8-2.6Z" fill="#c6363c" />
        <path d="M10 5v3.2M8.8 6.4h2.4" stroke="#fff" stroke-width="0.7" />
        <path d="M8.2 4.2 10 3l1.8 1.2Z" fill="#edb92e" />
      </template>
      <template v-else-if="locale === 'sk'">
        <rect width="24" height="5.34" fill="#fff" />
        <rect y="5.34" width="24" height="5.33" fill="#0b4ea2" />
        <rect y="10.67" width="24" height="5.33" fill="#ee1c25" />
        <path
          d="M7 4.4h6v4.8c0 1.9-3 3.2-3 3.2s-3-1.3-3-3.2Z"
          fill="#ee1c25"
          stroke="#fff"
          stroke-width="0.5"
        />
        <path
          d="M10 5.4v5.6M10 6.6c-.8-.8-1.6-.4-1.6.2M10 6.6c.8-.8 1.6-.4 1.6.2M10 8.4c-.8-.8-1.6-.4-1.6.2M10 8.4c.8-.8 1.6-.4 1.6.2"
          fill="none"
          stroke="#fff"
          stroke-width="0.6"
        />
      </template>
      <template v-else-if="locale === 'bn'">
        <rect width="24" height="16" fill="#006a4e" />
        <circle cx="10" cy="8" r="4.4" fill="#f42a41" />
      </template>
      <template v-else-if="locale === 'ms'">
        <rect width="24" height="16" fill="#fff" />
        <g fill="#cc0001">
          <rect width="24" height="1.15" />
          <rect y="2.29" width="24" height="1.15" />
          <rect y="4.57" width="24" height="1.15" />
          <rect y="6.86" width="24" height="1.15" />
          <rect y="9.14" width="24" height="1.15" />
          <rect y="11.43" width="24" height="1.15" />
          <rect y="13.71" width="24" height="1.15" />
        </g>
        <rect width="12" height="8.6" fill="#010066" />
        <circle cx="5.4" cy="4.3" r="2.6" fill="#ffcc00" />
        <circle cx="6.4" cy="4.3" r="2.2" fill="#010066" />
        <polygon
          points="0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309"
          fill="#ffcc00"
          transform="translate(8.6 4.3) scale(1.5)"
        />
      </template>
    </svg>
  </span>
</template>
