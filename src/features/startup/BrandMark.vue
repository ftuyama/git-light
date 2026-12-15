<script setup lang="ts">
import { useId } from 'vue'

/**
 * Inline copy of the app icon (`docs/icon.svg`, the source for `npm run icons`)
 * so its branches and nodes can animate on the startup screens. Keep the
 * geometry in sync with that file.
 */
const props = withDefaults(
  defineProps<{ animated?: boolean; syncToPageLoad?: boolean }>(),
  { animated: false, syncToPageLoad: false },
)

/**
 * Offsets the animation timeline by how long the page has already been alive so
 * the mark continues where the pre-mount boot splash left off instead of
 * replaying (or finishing) its entrance late.
 */
const shift = props.syncToPageLoad && typeof performance !== 'undefined' ? performance.now() : 0
const markStyle = shift > 0 ? { '--mark-shift': `-${Math.round(shift)}ms` } : undefined

const uid = useId()
const id = (name: string): string => `${uid}-${name}`
</script>

<template>
  <svg
    :class="['brand-mark', { 'is-animated': animated }]"
    :style="markStyle"
    viewBox="0 0 1024 1024"
    aria-hidden="true"
  >
    <defs>
      <filter :id="id('glow')" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="14" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter :id="id('glow-big')" x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="26" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <radialGradient :id="id('shine')" cx="38%" cy="30%" r="80%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.55" />
        <stop offset="45%" stop-color="#ffffff" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="id('box')" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1c2536" />
        <stop offset="55%" stop-color="#121826" />
        <stop offset="100%" stop-color="#0b0f17" />
      </linearGradient>
      <radialGradient :id="id('box-sheen')" cx="50%" cy="0%" r="90%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.10" />
        <stop offset="55%" stop-color="#ffffff" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="id('sweep')" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
        <stop offset="50%" stop-color="#ffffff" stop-opacity="0.16" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <clipPath :id="id('clip')">
        <rect x="8" y="8" width="1008" height="1008" rx="230" />
      </clipPath>
    </defs>

    <rect x="8" y="8" width="1008" height="1008" rx="230" :fill="`url(#${id('box')})`" />
    <rect x="8" y="8" width="1008" height="1008" rx="230" :fill="`url(#${id('box-sheen')})`" />
    <rect
      x="9.5"
      y="9.5"
      width="1005"
      height="1005"
      rx="228"
      fill="none"
      stroke="#ffffff"
      stroke-opacity="0.09"
      stroke-width="3"
    />

    <g fill="none" stroke-linecap="round">
      <g :filter="`url(#${id('glow')})`" stroke-width="38" opacity="0.9">
        <path
          class="branch branch-a"
          pathLength="1"
          d="M 182 432 C 200 520, 290 492, 390 512 C 460 526, 495 545, 518 558"
          stroke="#a371f7"
        />
        <path
          class="branch branch-b"
          pathLength="1"
          d="M 812 312 C 780 385, 705 372, 652 412 C 605 448, 556 485, 549 538"
          stroke="#58a6ff"
        />
        <path
          class="branch branch-c"
          pathLength="1"
          d="M 556 612 C 562 680, 622 692, 652 732 C 680 770, 686 795, 693 818"
          stroke="#3fb950"
        />
      </g>
      <g stroke-width="30">
        <path
          class="branch branch-a"
          pathLength="1"
          d="M 182 432 C 200 520, 290 492, 390 512 C 460 526, 495 545, 518 558"
          stroke="#b48cf9"
        />
        <path
          class="branch branch-b"
          pathLength="1"
          d="M 812 312 C 780 385, 705 372, 652 412 C 605 448, 556 485, 549 538"
          stroke="#79b8ff"
        />
        <path
          class="branch branch-c"
          pathLength="1"
          d="M 556 612 C 562 680, 622 692, 652 732 C 680 770, 686 795, 693 818"
          stroke="#56d364"
        />
      </g>
    </g>

    <g class="node node-purple" :filter="`url(#${id('glow')})`">
      <circle cx="178" cy="368" r="76" fill="#5b2ea6" />
      <circle cx="178" cy="368" r="76" fill="none" stroke="#a371f7" stroke-width="7" />
      <circle cx="178" cy="368" r="50" fill="#a371f7" />
      <circle cx="178" cy="368" r="50" :fill="`url(#${id('shine')})`" />
    </g>
    <g class="node node-blue" :filter="`url(#${id('glow-big')})`">
      <circle cx="826" cy="248" r="82" fill="#2f7bff" />
      <circle cx="826" cy="248" r="82" fill="none" stroke="#7db3ff" stroke-width="7" />
      <circle cx="826" cy="248" r="54" fill="#ffffff" />
    </g>
    <g class="node node-green" :filter="`url(#${id('glow')})`">
      <circle cx="542" cy="571" r="78" fill="#158a2e" />
      <circle cx="542" cy="571" r="78" fill="none" stroke="#3fb950" stroke-width="7" />
      <circle cx="542" cy="571" r="50" fill="#56d364" />
      <circle cx="542" cy="571" r="50" :fill="`url(#${id('shine')})`" />
    </g>
    <g class="node node-orange" :filter="`url(#${id('glow')})`">
      <circle cx="698" cy="880" r="76" fill="#b3540f" />
      <circle cx="698" cy="880" r="76" fill="none" stroke="#f0883e" stroke-width="7" />
      <circle cx="698" cy="880" r="50" fill="#f0883e" />
      <circle cx="698" cy="880" r="50" :fill="`url(#${id('shine')})`" />
    </g>

    <g :clip-path="`url(#${id('clip')})`" transform="rotate(18 512 512)">
      <rect
        class="mark-sheen"
        x="-520"
        y="8"
        width="260"
        height="1008"
        :fill="`url(#${id('sweep')})`"
      />
    </g>
  </svg>
</template>

<style scoped>
.brand-mark {
  display: block;
  overflow: visible;
}

.mark-sheen {
  display: none;
}

.brand-mark.is-animated .mark-sheen {
  display: block;
  animation: mark-sheen 1.1s cubic-bezier(0.3, 0.7, 0.3, 1)
    calc(0.55s + var(--mark-shift, 0ms)) both;
}

.brand-mark.is-animated .branch {
  stroke-dasharray: 1;
  animation: mark-draw 0.65s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.brand-mark.is-animated .branch-a {
  animation-delay: calc(0.08s + var(--mark-shift, 0ms));
}

.brand-mark.is-animated .branch-b {
  animation-delay: calc(0.18s + var(--mark-shift, 0ms));
}

.brand-mark.is-animated .branch-c {
  animation-delay: calc(0.28s + var(--mark-shift, 0ms));
}

.node {
  transform-box: fill-box;
  transform-origin: center;
}

.brand-mark.is-animated .node {
  --pop-delay: 0.35s;
  animation:
    mark-pop 0.55s cubic-bezier(0.22, 1, 0.36, 1)
      calc(var(--pop-delay) + var(--mark-shift, 0ms)) both,
    mark-pulse 2.8s ease-in-out calc(var(--pop-delay) + 1.4s + var(--mark-shift, 0ms)) infinite;
}

.brand-mark.is-animated .node-blue {
  --pop-delay: 0.47s;
}

.brand-mark.is-animated .node-green {
  --pop-delay: 0.59s;
}

.brand-mark.is-animated .node-orange {
  --pop-delay: 0.71s;
}

@keyframes mark-draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes mark-pop {
  from {
    opacity: 0;
    transform: scale(0.55);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes mark-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.82;
    transform: scale(1.05);
  }
}

@keyframes mark-sheen {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(1900px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .brand-mark.is-animated .branch,
  .brand-mark.is-animated .node {
    animation: none;
  }
  .brand-mark.is-animated .mark-sheen {
    display: none;
  }
}
</style>
