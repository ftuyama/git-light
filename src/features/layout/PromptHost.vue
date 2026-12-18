<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { storeToRefs } from 'pinia'
import Button from '@/components/ui/Button.vue'
import { usePromptStore } from '@/stores/prompt'
import { useUiStore } from '@/stores/ui'

const prompt = usePromptStore()
const ui = useUiStore()
const inputId = useId()
const barRef = ref<HTMLFormElement>()
const {
  open,
  mode,
  title,
  message,
  placeholder,
  value,
  confirmLabel,
  alternateLabel,
  cancelLabel,
  danger,
  alternateDanger,
} = storeToRefs(prompt)

const label = computed(() => message.value || title.value)

let focusSession = 0

watch(open, async (isOpen) => {
  const session = ++focusSession
  if (!isOpen) return
  await nextTick()

  // A closing context menu restores focus to its trigger a few frames later,
  // so keep reclaiming the bar's field until it sticks (same reason as the
  // inline branch-name input).
  for (const delay of [0, 0, 16, 50, 100, 150, 250]) {
    if (session !== focusSession) return
    await new Promise<void>((resolve) => setTimeout(resolve, delay))
    // A prompt should be editable as soon as the bar appears; a confirmation
    // focuses its primary button so Enter accepts it.
    const target = barRef.value?.querySelector<HTMLElement>('input, [data-prompt-confirm]')
    if (!target) return
    // The bar starts off-screen while it slides in; focusing it must not scroll
    // the window to bring it into view.
    target.focus({ preventScroll: true })
    if (document.activeElement === target) return
  }
})

function onKeydown(event: KeyboardEvent): void {
  if (!open.value) return
  if (event.key !== 'Escape') return
  event.preventDefault()
  prompt.cancel()
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <!-- The clip wrapper keeps the bar from overflowing the window while it
       slides in from the right. -->
  <div
    class="pointer-events-none absolute inset-x-0 top-0 z-40 overflow-hidden"
    :class="ui.compactToolbar ? 'h-12' : 'h-14'"
  >
    <Transition
      enter-active-class="transition-transform duration-150 ease-out"
      enter-from-class="translate-x-full"
      enter-to-class="translate-x-0"
    >
      <form
        v-if="open"
        ref="barRef"
        role="region"
        :aria-label="title"
        class="app-no-drag pointer-events-auto flex items-center justify-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-panel-raised)] px-3 shadow-md shadow-black/20"
        :class="ui.compactToolbar ? 'h-12' : 'h-14'"
        @submit.prevent="prompt.submit()"
      >
        <p
          class="min-w-0 whitespace-pre-line text-[13px] text-[var(--color-fg)]"
          :class="mode === 'prompt' ? 'max-w-[45%] shrink truncate' : 'max-w-[55%] shrink line-clamp-2'"
          :title="label"
        >
          {{ label }}
        </p>

        <label v-if="mode === 'prompt'" class="sr-only" :for="inputId">{{ label }}</label>
        <input
          v-if="mode === 'prompt'"
          :id="inputId"
          v-model="value"
          type="text"
          class="focus-ring h-8 w-[min(360px,40vw)] shrink-0 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-panel)] px-2.5 text-[13px] text-[var(--color-fg)] outline-none"
          :placeholder="placeholder"
        />

        <template v-if="mode === 'choice'">
          <Button variant="primary" size="sm" data-prompt-confirm @click="prompt.choose('yes')">
            {{ confirmLabel }}
          </Button>
          <Button
            :variant="alternateDanger ? 'danger' : 'secondary'"
            size="sm"
            @click="prompt.choose('no')"
          >
            {{ alternateLabel }}
          </Button>
        </template>
        <Button
          v-else
          :variant="danger ? 'danger' : 'primary'"
          size="sm"
          data-prompt-confirm
          @click="prompt.submit()"
        >
          {{ confirmLabel }}
        </Button>
        <Button variant="secondary" size="sm" @click="prompt.cancel()">
          {{ cancelLabel }}
        </Button>
      </form>
    </Transition>
  </div>
</template>
