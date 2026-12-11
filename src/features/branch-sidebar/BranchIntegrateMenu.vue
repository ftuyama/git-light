<script setup lang="ts">
import { computed } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from 'reka-ui'
import { ChevronRight, GitMerge, Spline } from '@lucide/vue'
import {
  MENU_CONTENT_CLASS,
  MENU_ITEM_CLASS,
  MENU_SUB_CONTENT_CLASS,
} from '@/components/ui/menu'
import { useBranchDragStore, branchIntegrateLabel } from '@/stores/branchDrag'
import { useRepositoryStore } from '@/stores/repository'
import { MERGE_MODE_OPTIONS, type MergeMode } from '@/lib/mergeMode'

const branchDrag = useBranchDragStore()
const repo = useRepositoryStore()

const request = computed(() => branchDrag.pendingIntegrate)
const source = computed(() => request.value?.source ?? null)
const target = computed(() => request.value?.target ?? null)
const sourceLabel = computed(() =>
  source.value ? branchIntegrateLabel(source.value) : '',
)
const targetLabel = computed(() =>
  target.value ? branchIntegrateLabel(target.value) : '',
)

/** Anchor the menu where the drop happened; viewport center when unknown. */
const anchorStyle = computed(() => {
  const zoom = viewportZoom()
  const x = request.value?.x ?? (typeof window === 'undefined' ? 0 : window.innerWidth / 2)
  const y = request.value?.y ?? (typeof window === 'undefined' ? 0 : window.innerHeight / 2)
  return {
    left: `${x / zoom}px`,
    top: `${y / zoom}px`,
  }
})

/**
 * The mock/web build falls back to CSS `zoom`, which scales fixed offsets.
 * Native Tauri page zoom does not, so this is a no-op there.
 */
function viewportZoom(): number {
  if (typeof document === 'undefined') return 1
  const zoom = Number.parseFloat(getComputedStyle(document.documentElement).zoom)
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1
}

const menuSide = computed(() => {
  const y = request.value?.y ?? (typeof window === 'undefined' ? 0 : window.innerHeight / 2)
  const height = typeof window === 'undefined' ? 0 : window.innerHeight
  return y > height - 300 ? 'top' : 'bottom'
})

const menuAlign = computed(() => {
  const x = request.value?.x ?? (typeof window === 'undefined' ? 0 : window.innerWidth / 2)
  const width = typeof window === 'undefined' ? 0 : window.innerWidth
  return x > width / 2 ? 'end' : 'start'
})

const open = computed({
  get: () => request.value != null,
  set: (value: boolean) => {
    if (!value) branchDrag.pendingIntegrate = null
  },
})

function run(mode: 'merge' | 'rebase', mergeMode?: MergeMode): void {
  const pending = branchDrag.pendingIntegrate
  if (!pending) return
  branchDrag.pendingIntegrate = null
  void repo.integrateBranches(pending.source, pending.target, mode, mergeMode)
}
</script>

<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger as-child>
      <span class="fixed z-50 h-px w-px" :style="anchorStyle" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :class="MENU_CONTENT_CLASS"
        :align="menuAlign"
        :side="menuSide"
        :side-offset="6"
        :collision-padding="8"
      >
        <div class="max-w-[260px] px-2 pt-1 pb-2 select-none">
          <div class="text-[11px] leading-snug text-[var(--color-fg-subtle)]">
            {{ $t('branches.integrate.title') }}
          </div>
          <div class="truncate font-mono text-[11px] text-[var(--color-fg-muted)]">
            {{ sourceLabel }} → {{ targetLabel }}
          </div>
        </div>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger :class="MENU_ITEM_CLASS" class="data-[state=open]:bg-[var(--color-hover)]">
            <GitMerge :size="15" />
            <span class="flex-1">
              {{ $t('graph.commitMenu.mergeBranchIntoCurrent', { branch: sourceLabel, current: targetLabel }) }}
            </span>
            <ChevronRight :size="14" class="text-[var(--color-fg-subtle)]" />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :class="MENU_SUB_CONTENT_CLASS">
              <DropdownMenuItem
                v-for="option in MERGE_MODE_OPTIONS"
                :key="option.value"
                :class="MENU_ITEM_CLASS"
                :title="$t(option.descriptionKey)"
                @select="run('merge', option.value)"
              >
                <span class="flex-1">{{ $t(option.labelKey) }}</span>
                <span class="max-w-[180px] truncate text-[10px] text-[var(--color-fg-subtle)]">
                  {{ $t(option.descriptionKey) }}
                </span>
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>

        <DropdownMenuSeparator class="my-1 h-px bg-[var(--color-border)]" />

        <DropdownMenuItem :class="MENU_ITEM_CLASS" @select="run('rebase')">
          <Spline :size="15" />
          <span class="flex-1">
            {{ $t('branches.integrate.rebaseDescription', { source: sourceLabel, target: targetLabel }) }}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
