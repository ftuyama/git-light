<script setup lang="ts">
import { useId } from 'vue'
import { storeToRefs } from 'pinia'
import Dialog from '@/components/ui/Dialog.vue'
import Button from '@/components/ui/Button.vue'
import { usePromptStore } from '@/stores/prompt'

const prompt = usePromptStore()
const inputId = useId()
const { open, mode, title, message, placeholder, value, confirmLabel, alternateLabel, cancelLabel, danger } =
  storeToRefs(prompt)
</script>

<template>
  <Dialog
    :open="open"
    :title="title"
    :danger="danger"
    @confirm="prompt.submit()"
    @cancel="prompt.cancel()"
  >
    <p v-if="message" class="text-sm text-[var(--color-fg-muted)]">{{ message }}</p>
    <label v-if="mode === 'prompt'" class="sr-only" :for="inputId">{{ placeholder || title }}</label>
    <input
      v-if="mode === 'prompt'"
      :id="inputId"
      v-model="value"
      type="text"
      class="focus-ring w-full rounded-md border border-[var(--color-border-strong)] bg-[var(--color-panel-raised)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none"
      :placeholder="placeholder"
      @keydown.enter="prompt.submit()"
    />

    <template #footer>
      <Button variant="ghost" @click="prompt.cancel()">{{ cancelLabel }}</Button>
      <template v-if="mode === 'choice'">
        <Button variant="secondary" @click="prompt.choose('no')">{{ alternateLabel }}</Button>
        <Button variant="primary" @click="prompt.choose('yes')">{{ confirmLabel }}</Button>
      </template>
      <Button v-else :variant="danger ? 'danger' : 'primary'" @click="prompt.submit()">
        {{ confirmLabel }}
      </Button>
    </template>
  </Dialog>
</template>
