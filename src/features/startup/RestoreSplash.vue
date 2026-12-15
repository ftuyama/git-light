<script setup lang="ts">
import { APP_NAME } from '@shared/app/metadata'
import BrandMark from './BrandMark.vue'

/**
 * Shown for the first moments of launch, before `bootstrap` knows whether the
 * previous session can be restored. It deliberately carries none of the startup
 * picker (repository list, clone/init, UI mode) so a returning user lands on
 * their last repository without the initial screen flashing by.
 */

// The pre-mount splash already rendered the same ring; start at its phase.
const pageElapsed = typeof performance !== 'undefined' ? Math.round(performance.now()) : 0
const ringStyle = pageElapsed > 0 ? { animationDelay: `-${pageElapsed}ms` } : undefined
</script>

<template>
  <div
    class="restore-splash relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-[var(--color-app)]"
    role="status"
    aria-live="polite"
  >
    <div data-tauri-drag-region class="app-drag absolute inset-x-0 top-0 z-10 h-12" aria-hidden="true" />
    <div class="splash-aura pointer-events-none absolute inset-0" aria-hidden="true">
      <span class="splash-blob splash-blob-a" />
      <span class="splash-blob splash-blob-b" />
      <span class="splash-blob splash-blob-c" />
    </div>
    <div class="splash-grid pointer-events-none absolute inset-0" aria-hidden="true" />

    <div class="relative flex flex-col items-center">
      <div class="splash-logo relative mb-7 flex size-[88px] items-center justify-center">
        <span class="splash-ring-track" aria-hidden="true" />
        <span class="splash-ring" :style="ringStyle" aria-hidden="true" />
        <BrandMark animated sync-to-page-load class="splash-mark relative size-[84px]" />
      </div>

      <h1 class="splash-title splash-wordmark text-[22px] font-semibold tracking-[-0.02em]">
        {{ APP_NAME }}
      </h1>
      <p class="splash-status mt-2 text-xs text-[var(--color-fg-muted)]">
        {{ $t('shell.startup.opening') }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.restore-splash {
  /* Soft light pool behind the mark; theme tokens keep every palette coherent. */
  background-image: radial-gradient(
    ellipse 55% 48% at 50% 42%,
    color-mix(in srgb, var(--color-accent) 10%, transparent),
    transparent 72%
  );
}

.splash-aura {
  overflow: hidden;
}

.splash-blob {
  position: absolute;
  border-radius: 9999px;
  will-change: transform;
}

.splash-blob-a {
  top: 38%;
  left: 50%;
  width: 560px;
  height: 520px;
  margin: -260px 0 0 -300px;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--color-accent) 16%, transparent),
    transparent
  );
  animation: splash-drift-a 22s ease-in-out infinite alternate;
}

.splash-blob-b {
  top: 42%;
  left: 50%;
  width: 460px;
  height: 420px;
  margin: -160px 0 0 60px;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--color-lane-0) 11%, transparent),
    transparent
  );
  animation: splash-drift-b 26s ease-in-out infinite alternate;
}

.splash-blob-c {
  top: 46%;
  left: 50%;
  width: 460px;
  height: 420px;
  margin: -260px 0 0 -460px;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--color-lane-1) 9%, transparent),
    transparent
  );
  animation: splash-drift-c 30s ease-in-out infinite alternate;
}

.splash-grid {
  background-image: radial-gradient(
    color-mix(in srgb, var(--color-fg) 16%, transparent) 1px,
    transparent 1.2px
  );
  background-size: 28px 28px;
  -webkit-mask-image: radial-gradient(ellipse 48% 44% at 50% 46%, #000, transparent 74%);
  mask-image: radial-gradient(ellipse 48% 44% at 50% 46%, #000, transparent 74%);
  opacity: 0.55;
}

.splash-mark {
  filter: drop-shadow(0 16px 26px color-mix(in srgb, #000 32%, transparent));
}

.splash-ring-track,
.splash-ring {
  position: absolute;
  inset: -14px;
  border-radius: 9999px;
  pointer-events: none;
}

.splash-ring-track {
  border: 1px solid color-mix(in srgb, var(--color-fg) 9%, transparent);
}

.splash-ring {
  padding: 1.5px;
  background: conic-gradient(
    from 0deg,
    transparent 0deg 200deg,
    color-mix(in srgb, var(--color-accent) 85%, transparent) 305deg,
    transparent 360deg
  );
  -webkit-mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  mask-composite: exclude;
  animation: splash-spin 1.9s linear infinite;
}

.splash-wordmark {
  background-image: linear-gradient(
    180deg,
    var(--color-fg),
    color-mix(in srgb, var(--color-fg) 72%, transparent)
  );
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.splash-status {
  animation:
    splash-fade-in 0.35s ease both,
    splash-breathe-text 2.4s ease-in-out 0.7s infinite;
}

@keyframes splash-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes splash-breathe-text {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.6;
  }
}

@keyframes splash-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes splash-drift-a {
  from {
    transform: translate3d(-24px, -12px, 0) scale(0.96);
  }
  to {
    transform: translate3d(24px, 14px, 0) scale(1.06);
  }
}

@keyframes splash-drift-b {
  from {
    transform: translate3d(18px, -10px, 0) scale(1.04);
  }
  to {
    transform: translate3d(-20px, 16px, 0) scale(0.95);
  }
}

@keyframes splash-drift-c {
  from {
    transform: translate3d(-14px, 12px, 0) scale(1);
  }
  to {
    transform: translate3d(18px, -14px, 0) scale(1.08);
  }
}

@media (prefers-reduced-motion: reduce) {
  .splash-status,
  .splash-ring,
  .splash-blob {
    animation: none;
  }
  .splash-ring {
    opacity: 0.5;
  }
}
</style>
