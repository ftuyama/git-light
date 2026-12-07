<script setup lang="ts">
import {
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuItemIndicator,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from 'reka-ui'
import { Check, ChevronRight } from '@lucide/vue'
import {
  MENU_CONTENT_CLASS,
  MENU_ITEM_CLASS,
  MENU_ITEM_DANGER_CLASS,
  MENU_SUB_CONTENT_CLASS,
  type MenuItem,
} from './menu'

defineProps<{ items: MenuItem[] }>()
</script>

<template>
  <ContextMenuRoot :modal="false">
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent :class="MENU_CONTENT_CLASS">
        <template v-for="(item, index) in items" :key="index">
          <div
            v-if="item.heading"
            class="max-w-[240px] px-2 pt-1 pb-2 text-[11px] leading-snug text-[var(--color-fg-subtle)] select-none"
          >
            {{ item.label }}
          </div>
          <ContextMenuSeparator
            v-else-if="item.separator"
            class="my-1 h-px bg-[var(--color-border)]"
          />
          <ContextMenuSub v-else-if="item.children">
            <ContextMenuSubTrigger
              :class="MENU_ITEM_CLASS"
              class="data-[state=open]:bg-[var(--color-hover)]"
              @pointerenter="item.onHover?.()"
            >
              <component v-if="item.icon" :is="item.icon" :size="15" />
              <span class="flex-1">{{ item.label }}</span>
              <ChevronRight :size="14" class="text-[var(--color-fg-subtle)]" />
            </ContextMenuSubTrigger>
            <ContextMenuPortal>
              <ContextMenuSubContent :class="MENU_SUB_CONTENT_CLASS">
                <template v-for="(child, childIndex) in item.children" :key="childIndex">
                  <ContextMenuSeparator
                    v-if="child.separator"
                    class="my-1 h-px bg-[var(--color-border)]"
                  />
                  <ContextMenuCheckboxItem
                    v-else-if="child.checked !== undefined"
                    :model-value="child.checked"
                    :class="MENU_ITEM_CLASS"
                    :disabled="child.disabled"
                    @select.prevent="child.onSelect?.()"
                    @pointerenter="child.onHover?.()"
                  >
                    <span class="flex w-4 items-center justify-center">
                      <ContextMenuItemIndicator>
                        <Check :size="14" />
                      </ContextMenuItemIndicator>
                    </span>
                    <span class="flex-1">{{ child.label }}</span>
                  </ContextMenuCheckboxItem>
                  <ContextMenuItem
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
                  </ContextMenuItem>
                </template>
              </ContextMenuSubContent>
            </ContextMenuPortal>
          </ContextMenuSub>
          <ContextMenuCheckboxItem
            v-else-if="item.checked !== undefined"
            :model-value="item.checked"
            :class="MENU_ITEM_CLASS"
            :disabled="item.disabled"
            @select.prevent="item.onSelect?.()"
            @pointerenter="item.onHover?.()"
          >
            <span class="flex w-4 items-center justify-center">
              <ContextMenuItemIndicator>
                <Check :size="14" />
              </ContextMenuItemIndicator>
            </span>
            <component v-if="item.icon" :is="item.icon" :size="15" />
            <span class="flex-1">{{ item.label }}</span>
          </ContextMenuCheckboxItem>
          <ContextMenuItem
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
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
