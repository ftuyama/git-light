<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { X } from '@lucide/vue'
import Button from './Button.vue'

const props = defineProps<{
  open: boolean
  title: string
  danger?: boolean
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const panelRef = ref<HTMLElement>()

function focusables(): HTMLElement[] {
  const panel = panelRef.value
  if (!panel) return []
  return Array.from(
    panel.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  )
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    // Prefer the text field: a prompt should be editable as soon as it opens.
    const target =
      panelRef.value?.querySelector<HTMLElement>('input, textarea, select') ??
      focusables()[0]
    target?.focus()
  },
)

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return
  if (event.key === 'Escape') {
    emit('cancel')
    return
  }
  if (event.key !== 'Tab') return
  const items = focusables()
  if (items.length === 0) return
  const first = items[0]!
  const last = items[items.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      @pointerdown.self.left="emit('cancel')"
    >
      <div
        ref="panelRef"
        class="w-full max-w-md rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-panel)] shadow-2xl"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
      >
        <header class="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
          <h2 class="text-sm font-semibold text-[var(--color-fg)]">{{ title }}</h2>
          <button
            class="focus-ring rounded p-1 text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :aria-label="$t('common.actions.close')"
            @click="emit('cancel')"
          >
            <X :size="16" />
          </button>
        </header>

        <div class="space-y-3 px-4 py-4">
          <slot />
        </div>

        <footer class="flex justify-end gap-2 border-t border-[var(--color-border)] px-4 py-3">
          <slot name="footer">
            <Button variant="ghost" @click="emit('cancel')">{{ $t('common.actions.cancel') }}</Button>
            <Button :variant="danger ? 'danger' : 'primary'" @click="emit('confirm')">{{ $t('shell.dialog.ok') }}</Button>
          </slot>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
