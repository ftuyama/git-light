<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { ChevronRight, GitCommitHorizontal } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import Button from '@/components/ui/Button.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import { useRepositoryStore } from '@/stores/repository'

const repo = useRepositoryStore()
const { t } = useI18n()
const { commitMessage, commitDescription, amend } = storeToRefs(repo)
const summaryId = useId()
const descriptionId = useId()
const amendId = useId()
const optionsId = useId()
const optionsOpen = ref(false)
const pushAfterCommit = ref(false)
const forcePush = ref(false)

const commitBusy = computed(
  () =>
    repo.busyAction === 'commit' ||
    repo.busyAction === 'amend' ||
    repo.busyAction === 'commit-and-push' ||
    repo.busyAction === 'commit-and-force-push',
)

const stagedCount = computed(() => repo.stagedFiles.length)

const commitButtonLabel = computed(() =>
  commitMessage.value.trim()
    ? t(amend.value ? 'workingTree.commit.summaryAmend' : 'workingTree.commit.summary', {
        count: stagedCount.value,
      })
    : t('workingTree.commit.summaryRequired'),
)

const summaryPlaceholder = computed(() =>
  amend.value
    ? t('workingTree.commit.summaryPlaceholderAmend')
    : t('workingTree.commit.summaryPlaceholder'),
)

/** Git convention: keep the subject at or under 72 characters. */
const SUMMARY_MAX_LENGTH = 72
const summaryRemaining = computed(() =>
  Math.max(0, SUMMARY_MAX_LENGTH - commitMessage.value.length),
)

/** Merge commits arrive with a prepared message; surface it instead of an empty box. */
watch(
  () => repo.repository?.state?.mergeMessage,
  (message) => {
    if (!message) return
    if (commitMessage.value.trim() || commitDescription.value.trim()) return
    const [title, ...body] = message.split('\n')
    commitMessage.value = title?.slice(0, SUMMARY_MAX_LENGTH) ?? ''
    commitDescription.value = body
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n')
      .trim()
  },
  { immediate: true },
)

async function runCommit(): Promise<void> {
  const force = forcePush.value
  const push = pushAfterCommit.value || force
  await repo.commit({ thenPush: push, forcePush: force })
  // A successful commit clears the draft; drop one-shot push flags so the next
  // commit doesn't inherit a force push by accident.
  if (!repo.commitMessage.trim()) {
    pushAfterCommit.value = false
    forcePush.value = false
  }
}
</script>

<template>
  <div class="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-panel)] p-3">
    <label
      :for="amendId"
      class="mb-2 flex items-center gap-2 text-[12px] text-[var(--color-fg-muted)]"
      :title="repo.canAmend ? undefined : $t('workingTree.commit.noCommitsToAmend')"
    >
      <Checkbox
        :id="amendId"
        :model-value="amend"
        :disabled="!repo.canAmend && !amend"
        :aria-label="$t('workingTree.commit.amend')"
        @update:model-value="(value) => repo.setAmend(value)"
      />
      {{ $t('workingTree.commit.amend') }}
    </label>

    <div
      class="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-app)] focus-within:border-[var(--color-accent-strong)]"
    >
      <div class="relative">
        <label class="sr-only" :for="summaryId">{{ summaryPlaceholder }}</label>
        <input
          :id="summaryId"
          v-model="commitMessage"
          type="text"
          :placeholder="summaryPlaceholder"
          :maxlength="SUMMARY_MAX_LENGTH"
          spellcheck="false"
          class="w-full bg-transparent px-3 pt-2.5 pb-2 pe-10 text-[14px] font-medium text-[var(--color-fg)] placeholder:text-[var(--color-fg-subtle)] focus:outline-none"
        />
        <span
          class="pointer-events-none absolute top-2.5 right-3 text-[11px] tabular-nums text-[var(--color-fg-subtle)]"
          :title="$t('workingTree.commit.summaryLimit', { count: SUMMARY_MAX_LENGTH })"
        >
          {{ summaryRemaining }}
        </span>
      </div>
      <label class="sr-only" :for="descriptionId">{{ $t('workingTree.commit.descriptionPlaceholder') }}</label>
      <textarea
        :id="descriptionId"
        v-model="commitDescription"
        :placeholder="$t('workingTree.commit.descriptionPlaceholder')"
        rows="2"
        spellcheck="false"
        class="w-full resize-none overflow-x-hidden border-t border-[var(--color-border)] bg-transparent px-3 pt-1 pb-3 text-[13px] break-words text-[var(--color-fg-muted)] placeholder:text-[var(--color-fg-subtle)] focus:outline-none"
      />
    </div>

    <div class="mt-2.5">
      <button
        type="button"
        class="focus-ring mb-1.5 flex items-center gap-1 rounded text-[11px] font-medium text-[var(--color-fg-subtle)] transition-colors hover:text-[var(--color-fg-muted)]"
        :aria-expanded="optionsOpen"
        :aria-controls="optionsId"
        @click="optionsOpen = !optionsOpen"
      >
        <ChevronRight
          :size="12"
          class="shrink-0 transition-transform duration-150"
          :class="optionsOpen ? 'rotate-90' : ''"
        />
        {{ $t('workingTree.commit.commitOptions') }}
      </button>
      <div v-if="optionsOpen" :id="optionsId" class="mb-2 flex flex-col gap-1">
        <label class="flex items-center gap-2 text-[12px] text-[var(--color-fg-muted)]">
          <Checkbox
            :model-value="pushAfterCommit"
            :aria-label="
              $t(amend ? 'workingTree.commit.amendAndPush' : 'workingTree.commit.commitAndPush')
            "
            @update:model-value="(value) => (pushAfterCommit = value)"
          />
          {{ $t(amend ? 'workingTree.commit.amendAndPush' : 'workingTree.commit.commitAndPush') }}
        </label>
        <label class="flex items-center gap-2 text-[12px] text-[var(--color-danger)]">
          <Checkbox
            :model-value="forcePush"
            :aria-label="$t('workingTree.commit.commitAndForcePush')"
            @update:model-value="(value) => (forcePush = value)"
          />
          {{ $t('workingTree.commit.commitAndForcePush') }}
        </label>
      </div>
      <Button
        variant="primary"
        block
        :icon="GitCommitHorizontal"
        :disabled="!repo.canCommit"
        :busy="commitBusy"
        @click="runCommit"
      >
        {{ commitButtonLabel }}
      </Button>
    </div>
  </div>
</template>
