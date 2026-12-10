<script setup lang="ts">
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from 'reka-ui'
import { Check, ChevronRight } from '@lucide/vue'
import Avatar from './Avatar.vue'
import {
  MENU_CONTENT_CLASS,
  MENU_ITEM_CLASS,
  MENU_ITEM_DANGER_CLASS,
  MENU_SUB_CONTENT_CLASS,
  type MenuItem,
} from './menu'

withDefaults(
  defineProps<{
    items: MenuItem[]
    align?: 'start' | 'center' | 'end'
    side?: 'top' | 'right' | 'bottom' | 'left'
    /** Offset the content along the alignment axis, e.g. to align it with a wider trigger group. */
    alignOffset?: number
  }>(),
  { align: 'start', side: 'bottom', alignOffset: 0 },
)
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <slot />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :align="align"
        :side="side"
        :side-offset="6"
        :align-offset="alignOffset"
        :class="MENU_CONTENT_CLASS"
      >
        <template v-for="(item, index) in items" :key="index">
          <div
            v-if="item.heading"
            class="max-w-[240px] px-2 pt-1 pb-2 text-[11px] leading-snug text-[var(--color-fg-subtle)] select-none"
          >
            {{ item.label }}
          </div>
          <DropdownMenuSeparator
            v-else-if="item.separator"
            class="my-1 h-px bg-[var(--color-border)]"
          />
          <DropdownMenuSub v-else-if="item.children">
            <DropdownMenuSubTrigger
              :class="MENU_ITEM_CLASS"
              class="data-[state=open]:bg-[var(--color-hover)]"
              @pointerenter="item.onHover?.()"
            >
              <component v-if="item.icon" :is="item.icon" :size="15" />
              <span class="flex-1">{{ item.label }}</span>
              <ChevronRight :size="14" class="text-[var(--color-fg-subtle)]" />
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent :class="MENU_SUB_CONTENT_CLASS">
                <template v-for="(child, childIndex) in item.children" :key="childIndex">
                  <DropdownMenuSeparator
                    v-if="child.separator"
                    class="my-1 h-px bg-[var(--color-border)]"
                  />
                  <DropdownMenuCheckboxItem
                    v-else-if="child.checked !== undefined"
                    :model-value="child.checked"
                    :class="MENU_ITEM_CLASS"
                    @select.prevent="child.onSelect?.()"
                    @pointerenter="child.onHover?.()"
                  >
                    <Avatar v-if="child.avatar" :author="child.avatar" :size="16" />
                    <span class="flex-1">{{ child.label }}</span>
                    <DropdownMenuItemIndicator class="flex w-4 items-center justify-center">
                      <Check :size="14" />
                    </DropdownMenuItemIndicator>
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuItem
                    v-else
                    :class="child.danger ? MENU_ITEM_DANGER_CLASS : MENU_ITEM_CLASS"
                    :disabled="child.disabled"
                    @select="child.onSelect?.()"
                    @pointerenter="child.onHover?.()"
                  >
                    <component v-if="child.icon" :is="child.icon" :size="15" />
                    <span class="flex-1">{{ child.label }}</span>
                    <kbd
                      v-if="child.shortcut"
                      class="font-mono text-[10px] text-[var(--color-fg-subtle)] group-data-[highlighted]:text-white/70"
                    >
                      {{ child.shortcut }}
                    </kbd>
                  </DropdownMenuItem>
                </template>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuItem
            v-else-if="item.onSetDefault"
            :class="MENU_ITEM_CLASS"
            :aria-label="item.label"
            @select="item.onSelect?.()"
            @pointerenter="item.onHover?.()"
          >
            <span
              role="radio"
              :aria-checked="item.checked === true"
              :aria-label="item.radioTitle"
              :title="item.radioTitle"
              class="-mx-1.5 flex h-8 w-7 shrink-0 cursor-pointer items-center justify-center"
              @click.stop.prevent="item.onSetDefault?.()"
              @pointerdown.stop
              @pointerup.stop
            >
              <span
                class="flex h-4 w-4 items-center justify-center rounded-full border border-current"
                :class="item.checked ? '' : 'opacity-50'"
              >
                <span v-if="item.checked" class="h-2 w-2 rounded-full bg-current" />
              </span>
            </span>
            <component v-if="item.icon" :is="item.icon" :size="15" />
            <span class="flex-1">{{ item.label }}</span>
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem
            v-else-if="item.checked !== undefined"
            :model-value="item.checked"
            :class="MENU_ITEM_CLASS"
            @select.prevent="item.onSelect?.()"
            @pointerenter="item.onHover?.()"
          >
            <component v-if="item.icon" :is="item.icon" :size="15" />
            <span class="flex-1">{{ item.label }}</span>
            <DropdownMenuItemIndicator class="flex w-4 items-center justify-center">
              <Check :size="14" />
            </DropdownMenuItemIndicator>
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem
            v-else
            :class="item.danger ? MENU_ITEM_DANGER_CLASS : MENU_ITEM_CLASS"
            :disabled="item.disabled"
            @select="item.onSelect?.()"
            @pointerenter="item.onHover?.()"
          >
            <component v-if="item.icon" :is="item.icon" :size="15" />
            <span class="flex-1">{{ item.label }}</span>
            <kbd
              v-if="item.shortcut"
              class="font-mono text-[10px] text-[var(--color-fg-subtle)] group-data-[highlighted]:text-white/70"
            >
              {{ item.shortcut }}
            </kbd>
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
