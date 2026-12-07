<script setup lang="ts">
import { nextTick, ref, watch, type Component } from 'vue'
import { Globe, RefreshCw, X } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import Button from '@/components/ui/Button.vue'
import GithubIcon from '@/components/icons/GithubIcon.vue'
import KofiIcon from '@/components/icons/KofiIcon.vue'
import { APP_LINKS, THIRD_PARTY_CREDITS, type AppLinkId } from '@shared/app/credits'
import { APP_LICENSE, APP_MAKER, APP_NAME, APP_VERSION } from '@shared/app/metadata'
import iconUrl from '@/assets/icon.png'
import { openExternalUrl } from '@/lib/tauri/appBridge'
import { runUpdateCheck } from '@/lib/tauri/updateCheck'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const { aboutOpen } = storeToRefs(ui)

const closeButton = ref<HTMLButtonElement>()
const checkingUpdates = ref(false)
const year = new Date().getFullYear()

const linkIcons: Record<AppLinkId, Component> = {
  website: Globe,
  github: GithubIcon,
  kofi: KofiIcon,
}

const linkLabelKeys: Record<AppLinkId, string> = {
  website: 'settings.credits.website',
  github: 'settings.credits.sourceCode',
  kofi: 'settings.credits.sponsor',
}

function close(): void {
  ui.closeAbout()
}

function openLink(url: string): void {
  void openExternalUrl(url)
}

async function checkUpdates(): Promise<void> {
  if (checkingUpdates.value) return
  checkingUpdates.value = true
  try {
    await runUpdateCheck('menu')
  } catch (error) {
    console.error('[git-light] update check failed:', error)
  } finally {
    checkingUpdates.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}

watch(aboutOpen, async (open) => {
  if (!open) return
  await nextTick()
  closeButton.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="aboutOpen"
      class="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      @pointerdown.self.left="close"
    >
      <div
        class="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-panel)] shadow-2xl"
        role="dialog"
        aria-modal="true"
        :aria-label="$t('menu.about', { app: APP_NAME })"
        @keydown="onKeydown"
      >
        <header class="flex items-start gap-4 border-b border-[var(--color-border)] px-5 py-5">
          <img :src="iconUrl" alt="" width="56" height="56" class="h-14 w-14 shrink-0 rounded-xl" />
          <div class="min-w-0 flex-1">
            <h2 class="text-lg font-semibold text-[var(--color-fg)]">{{ APP_NAME }}</h2>
            <p class="mt-0.5 text-[12px] text-[var(--color-fg-muted)]">
              {{ $t('settings.credits.version', { version: APP_VERSION }) }}
            </p>
          </div>
          <button
            ref="closeButton"
            type="button"
            class="focus-ring -me-1 shrink-0 rounded p-1 text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :aria-label="$t('common.actions.close')"
            @click="close"
          >
            <X :size="16" />
          </button>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p class="text-[12px] leading-relaxed text-[var(--color-fg-muted)]">
            {{ $t('settings.credits.description') }}
          </p>

          <div class="mt-4 flex flex-wrap gap-2">
            <button
              v-for="link in APP_LINKS"
              :key="link.id"
              type="button"
              class="focus-ring inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-panel-raised)] px-2.5 py-1.5 text-[12px] text-[var(--color-fg)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-accent)]"
              @click="openLink(link.url)"
            >
              <component :is="linkIcons[link.id]" :size="14" class="shrink-0" />
              {{ $t(linkLabelKeys[link.id]) }}
            </button>
          </div>

          <section class="mt-5">
            <h3
              class="pb-1 text-[11px] font-semibold tracking-wide text-[var(--color-fg-subtle)] uppercase"
            >
              {{ $t('settings.credits.openSource') }}
            </h3>
            <p class="mb-2 text-[12px] text-[var(--color-fg-muted)]">
              {{ $t('settings.credits.openSourceDescription') }}
            </p>
            <ul
              class="divide-y divide-[var(--color-border)] rounded-lg border border-[var(--color-border)]"
            >
              <li
                v-for="credit in THIRD_PARTY_CREDITS"
                :key="credit.name"
                class="flex items-center justify-between gap-3 px-3 py-2"
              >
                <button
                  type="button"
                  class="focus-ring min-w-0 truncate rounded text-start text-[13px] text-[var(--color-fg)] hover:text-[var(--color-accent)]"
                  @click="openLink(credit.url)"
                >
                  {{ credit.name }}
                </button>
                <span class="shrink-0 text-[11px] text-[var(--color-fg-subtle)]">
                  {{ credit.license }}
                </span>
              </li>
            </ul>
          </section>
        </div>

        <footer
          class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] px-5 py-3"
        >
          <p class="text-[11px] text-[var(--color-fg-subtle)]">
            © {{ year }} {{ APP_MAKER }} ·
            {{ $t('settings.credits.license', { license: APP_LICENSE }) }}
          </p>
          <div class="flex gap-2">
            <Button
              variant="secondary"
              :icon="RefreshCw"
              :busy="checkingUpdates"
              @click="checkUpdates"
            >
              {{ $t('menu.checkForUpdates') }}
            </Button>
            <Button variant="primary" @click="close">{{ $t('common.actions.close') }}</Button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
