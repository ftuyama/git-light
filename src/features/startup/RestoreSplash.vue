<script setup lang="ts">
import iconUrl from '@/assets/icon.png'

/**
 * Shown for the first moments of launch, before `bootstrap` knows whether the
 * previous session can be restored. It deliberately carries none of the startup
 * picker (repository list, clone/init, UI mode) so a returning user lands on
 * their last repository without the initial screen flashing by.
 */
</script>

<template>
  <div
    class="restore-splash relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-[var(--color-app)]"
    role="status"
    aria-live="polite"
  >
    <div data-tauri-drag-region class="app-drag absolute inset-x-0 top-0 z-10 h-12" aria-hidden="true" />
    <div class="splash-aura pointer-events-none absolute inset-0" aria-hidden="true" />

    <div class="relative flex flex-col items-center">
      <div class="splash-logo relative mb-5 flex size-[88px] items-center justify-center">
        <div
          class="splash-halo absolute inset-1 rounded-[28px] bg-[var(--color-accent)] opacity-40 blur-2xl"
          aria-hidden="true"
        />
        <img
          :src="iconUrl"
          alt=""
          width="88"
          height="88"
          class="relative size-[88px] rounded-[22px] shadow-xl shadow-black/25"
        />
      </div>

      <h1 class="splash-title text-2xl font-semibold tracking-tight text-[var(--color-fg)]">
        Git Light
      </h1>
      <p class="splash-status mt-1.5 text-xs text-[var(--color-fg-muted)]">
        {{ $t('shell.startup.opening') }}
      </p>

      <div
        class="splash-track mt-6 h-[3px] w-32 overflow-hidden rounded-full bg-[var(--color-border-strong)]"
        aria-hidden="true"
      >
        <div
          class="splash-bar h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[var(--color-accent)] to-transparent"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.restore-splash {
  /* Soft light pool behind the mark; theme tokens keep every palette coherent. */
  background-image:
    radial-gradient(
      ellipse 55% 48% at 50% 42%,
      color-mix(in srgb, var(--color-accent) 13%, transparent),
      transparent 72%
    ),
    radial-gradient(
      ellipse 38% 34% at 60% 58%,
      color-mix(in srgb, var(--color-lane-0) 8%, transparent),
      transparent 72%
    );
}

.splash-logo {
  animation: splash-rise 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.splash-title {
  animation: splash-rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.1s both;
}

.splash-status {
  animation: splash-rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.18s both;
}

.splash-track {
  animation: splash-rise 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.26s both;
}

.splash-halo {
  animation: splash-breathe 3s ease-in-out infinite alternate;
}

.splash-bar {
  animation: splash-slide 1.4s cubic-bezier(0.65, 0, 0.35, 1) infinite;
}

@keyframes splash-rise {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes splash-breathe {
  from {
    opacity: 0.22;
    transform: scale(0.9);
  }
  to {
    opacity: 0.48;
    transform: scale(1.12);
  }
}

@keyframes splash-slide {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(220%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .splash-logo,
  .splash-title,
  .splash-status,
  .splash-track,
  .splash-halo,
  .splash-bar {
    animation: none;
  }
  .splash-halo {
    opacity: 0.3;
  }
  .splash-bar {
    width: 100%;
    opacity: 0.5;
  }
}
</style>
