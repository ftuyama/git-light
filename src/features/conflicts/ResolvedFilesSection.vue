<script setup lang="ts">
import { ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
import ResolvedFileRow from './ResolvedFileRow.vue'

defineProps<{ paths: string[] }>()

const emit = defineEmits<{ select: [path: string] }>()

const open = ref(true)
</script>

<template>
  <section v-if="paths.length" class="flex h-full min-h-0 flex-col">
    <button
      type="button"
      class="focus-ring flex h-9 w-full shrink-0 items-center gap-1.5 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase hover:bg-[var(--color-hover)]"
      :aria-expanded="open"
      @click="open = !open"
    >
      <ChevronDown
        :size="13"
        class="shrink-0 transition-transform"
        :class="open ? '' : '-rotate-90'"
      />
      <span class="flex-1 truncate text-start">
        {{ $t('conflicts.panel.resolvedFiles', { count: paths.length }) }}
      </span>
    </button>
    <div v-if="open" class="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
      <ResolvedFileRow
        v-for="path in paths"
        :key="path"
        :path="path"
        @select="emit('select', path)"
      />
    </div>
  </section>
</template>
