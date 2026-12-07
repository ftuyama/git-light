<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import {
  DEFAULT_PROFILE_ICON,
  PROFILE_ICON_IDS,
  type Profile,
  type ProfileIconId,
} from '@/lib/profiles'
import { useProfilesStore } from '@/stores/profiles'
import ProfileIcon from './ProfileIcon.vue'

const props = defineProps<{
  open: boolean
  /** `null` opens the create form; a profile opens the edit form. */
  profile: Profile | null
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
}>()

const { t } = useI18n()
const profiles = useProfilesStore()

const name = ref('')
const icon = ref<ProfileIconId>(DEFAULT_PROFILE_ICON)
const copyConfig = ref(true)
const nameError = ref(false)
const deleteArmed = ref(false)
const busy = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)

const isEdit = computed(() => props.profile !== null)
const canDelete = computed(() => isEdit.value && profiles.canDelete)
const title = computed(() =>
  isEdit.value ? t('shell.profiles.editTitle') : t('shell.profiles.createTitle'),
)

function nextDefaultName(): string {
  let index = profiles.profiles.length + 1
  const names = new Set(profiles.profiles.map((profile) => profile.name))
  while (names.has(t('shell.profiles.defaultName', { n: index }))) index += 1
  return t('shell.profiles.defaultName', { n: index })
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = props.profile?.name ?? nextDefaultName()
    icon.value = props.profile?.icon ?? DEFAULT_PROFILE_ICON
    copyConfig.value = true
    nameError.value = false
    deleteArmed.value = false
    busy.value = false
    // The profile dropdown restores focus to its trigger while closing, after
    // the dialog has mounted. Wait two frames so the name field wins.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => nameInput.value?.focus())
    })
  },
)

function close(): void {
  emit('update:open', false)
}

async function submit(): Promise<void> {
  const trimmed = name.value.trim()
  if (!trimmed) {
    nameError.value = true
    return
  }
  busy.value = true
  try {
    if (props.profile) {
      await profiles.updateProfile(props.profile.id, { name: trimmed, icon: icon.value })
    } else {
      await profiles.createProfile({ name: trimmed, icon: icon.value, copyConfig: copyConfig.value })
    }
    close()
  } finally {
    busy.value = false
  }
}

async function remove(): Promise<void> {
  const profile = props.profile
  if (!profile) return
  if (!deleteArmed.value) {
    deleteArmed.value = true
    return
  }
  busy.value = true
  try {
    await profiles.deleteProfile(profile.id)
    close()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Dialog
    :open="open"
    :title="title"
    :danger="deleteArmed"
    @cancel="close"
  >
    <label class="block">
      <span class="mb-1 block text-xs font-medium text-[var(--color-fg-muted)]">
        {{ t('shell.profiles.name') }}
      </span>
      <input
        ref="nameInput"
        v-model="name"
        type="text"
        data-testid="profile-name"
        :placeholder="t('shell.profiles.namePlaceholder')"
        class="focus-ring w-full rounded-md border border-[var(--color-border)] bg-[var(--color-app)] px-2.5 py-1.5 text-[13px] text-[var(--color-fg)]"
        @input="nameError = false"
        @keydown.enter.prevent="submit"
      />
      <span v-if="nameError" class="mt-1 block text-xs text-[var(--color-danger)]">
        {{ t('shell.profiles.nameRequired') }}
      </span>
    </label>

    <div>
      <span class="mb-1 block text-xs font-medium text-[var(--color-fg-muted)]">
        {{ t('shell.profiles.icon') }}
      </span>
      <div class="grid grid-cols-8 gap-1">
        <button
          v-for="option in PROFILE_ICON_IDS"
          :key="option"
          type="button"
          class="focus-ring flex h-8 w-8 items-center justify-center rounded-md border transition-colors"
          :class="
            option === icon
              ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              : 'border-[var(--color-border)] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]'
          "
          :aria-label="option"
          :aria-pressed="option === icon"
          @click="icon = option"
        >
          <ProfileIcon :icon="option" :size="15" />
        </button>
      </div>
    </div>

    <div v-if="!isEdit" class="space-y-1.5">
      <span class="block text-xs font-medium text-[var(--color-fg-muted)]">
        {{ t('shell.profiles.startTitle') }}
      </span>
      <label
        class="flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 transition-colors"
        :class="
          copyConfig
            ? 'border-[var(--color-border)] hover:bg-[var(--color-hover)]'
            : 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
        "
      >
        <input v-model="copyConfig" type="radio" :value="false" class="mt-0.5" />
        <span>
          <span class="block text-[13px] text-[var(--color-fg)]">{{ t('shell.profiles.start') }}</span>
          <span class="block text-xs text-[var(--color-fg-subtle)]">{{ t('shell.profiles.startHint') }}</span>
        </span>
      </label>
      <label
        class="flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 transition-colors"
        :class="
          copyConfig
            ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
            : 'border-[var(--color-border)] hover:bg-[var(--color-hover)]'
        "
      >
        <input v-model="copyConfig" type="radio" :value="true" class="mt-0.5" />
        <span>
          <span class="block text-[13px] text-[var(--color-fg)]">{{ t('shell.profiles.copy') }}</span>
          <span class="block text-xs text-[var(--color-fg-subtle)]">{{ t('shell.profiles.copyHint') }}</span>
        </span>
      </label>
    </div>

    <p v-if="isEdit" class="text-xs text-[var(--color-fg-subtle)]">
      {{ t('shell.profiles.deleteHint') }}
    </p>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <Button
          v-if="canDelete"
          variant="danger"
          :disabled="busy"
          data-testid="profile-delete"
          @click="remove"
        >
          {{ deleteArmed ? t('shell.profiles.confirmDelete') : t('shell.profiles.delete') }}
        </Button>
        <span v-else />

        <div class="flex items-center gap-2">
          <Button variant="ghost" :disabled="busy" @click="close">
            {{ t('common.actions.cancel') }}
          </Button>
          <Button variant="primary" :disabled="busy" @click="submit">
            {{ isEdit ? t('shell.profiles.save') : t('shell.profiles.create') }}
          </Button>
        </div>
      </div>
    </template>
  </Dialog>
</template>
