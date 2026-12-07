<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Pencil, Plus } from '@lucide/vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import type { Profile } from '@/lib/profiles'
import { useProfilesStore } from '@/stores/profiles'
import ProfileDialog from './ProfileDialog.vue'
import ProfileIcon from './ProfileIcon.vue'
import { PROFILE_ICONS } from './icons'

const { t } = useI18n()
const profiles = useProfilesStore()

const dialogOpen = ref(false)
const editing = ref<Profile | null>(null)

const active = computed(() => profiles.activeProfile)

const items = computed<MenuItem[]>(() => [
  { heading: true, label: t('shell.profiles.heading') },
  ...profiles.profiles.map((profile) => ({
    label: profile.name,
    icon: PROFILE_ICONS[profile.icon],
    checked: profile.id === profiles.activeId,
    onSelect: () => void profiles.switchProfile(profile.id),
  })),
  { separator: true },
  {
    label: t('shell.profiles.new'),
    icon: Plus,
    onSelect: () => openCreate(),
  },
  {
    label: t('shell.profiles.edit'),
    icon: Pencil,
    disabled: !active.value,
    onSelect: () => openEdit(),
  },
])

function openCreate(): void {
  editing.value = null
  openDialog()
}

function openEdit(): void {
  if (!active.value) return
  editing.value = { ...active.value }
  openDialog()
}

/**
 * The dropdown restores focus to its trigger while closing. Opening the modal
 * only afterwards keeps that restore from stealing focus out of the name
 * field, and finishes the menu's click before the backdrop exists.
 */
function openDialog(): void {
  window.setTimeout(() => {
    dialogOpen.value = true
  }, 0)
}
</script>

<template>
  <DropdownMenu :items="items" align="end">
    <button
      type="button"
      data-testid="profile-switcher"
      class="app-no-drag focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-strong)] bg-[var(--color-panel)] text-[var(--color-fg-muted)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
      :aria-label="t('shell.profiles.button')"
      :title="active?.name"
    >
      <ProfileIcon :icon="active?.icon ?? 'user'" :size="15" />
    </button>
  </DropdownMenu>

  <ProfileDialog v-model:open="dialogOpen" :profile="editing" />
</template>
