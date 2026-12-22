<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Check,
  Cherry,
  Copy,
  ExternalLink,
  EyeOff,
  GitBranch,
  GitCompare,
  GitMerge,
  ListTree,
  RotateCcw,
  Spline,
  Tag as TagIcon,
  Trash2,
  TreePine,
  Undo2,
} from '@lucide/vue'
import Avatar from '@/components/ui/Avatar.vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import RefChip from './RefChip.vue'
import BranchRefChip from './BranchRefChip.vue'
import BranchNameChipInput from './BranchNameChipInput.vue'
import { worktreeForBranch } from './branchChipMenuItems'
import { useBranchInputFocus } from './composables/useBranchInputFocus'
import type { MenuItem } from '@/components/ui/menu'
import { relativeTime } from '@/lib/format'
import { openExternalUrl } from '@/lib/tauri/appBridge'
import { authorKey } from '@/lib/graph/authorKey'
import { isHeadSymbolicRef } from '@/lib/git/headRef'
import { formatRefLabel } from '@shared/git/refLabel'
import { githubCommitUrl } from '@shared/git/githubUrl'
import type { Branch, Commit, Ref } from '@/types/git'
import type { CommitColumnWidthKey } from '@/lib/preferences'
import type { GraphLayout, GraphNode } from '@/lib/graph/computeGraphLayout'
import { findLaneBranchPreview } from '@/lib/graph/commitLaneBranchPreview'
import { branchFromRef } from '@/features/branch-sidebar/branchRefUtils'
import { remoteNameFromRef } from '@/lib/git/remoteProvider'
import { nodeEdgeEndInset } from '@/lib/graph/nodeEdgeInset'
import { useRepositoryStore } from '@/stores/repository'
import { useInteractiveRebaseStore } from '@/stores/interactiveRebase'
import { usePromptStore } from '@/stores/prompt'
import { useSelectionStore, PENDING_BRANCH_ROW } from '@/stores/selection'
import { useToastStore } from '@/stores/toast'
import { useUiStore } from '@/stores/ui'
import { storeToRefs } from 'pinia'
import { ROW_LEFT_PADDING } from './composables/useCommitGraphColumns'

const props = defineProps<{
  commit: Commit
  commitIndex: number
  graphNode: GraphNode | null
  graphLayout: GraphLayout
  graphWidth: number
  nodeX: number
  nodeSize: number
  rowHeight: number
  selected: boolean
  fillColumn: CommitColumnWidthKey
}>()

const repo = useRepositoryStore()
const selection = useSelectionStore()
const interactiveRebase = useInteractiveRebaseStore()
const toast = useToastStore()
const ui = useUiStore()
const { t } = useI18n()
const { columnWidths } = storeToRefs(ui)
const { hoveredSha, branchCreation } = storeToRefs(selection)

function refDisplayLabel(ref: Ref): string {
  return ref.label || formatRefLabel(ref.name, ref.type)
}

function refPriority(ref: Ref): number {
  if (ref.isHead) return 0
  if (ref.type === 'localBranch') return 1
  if (ref.type === 'remoteBranch') return 2
  return 3
}

interface DisplayRef {
  ref: Ref
  hasLocal: boolean
  hasRemote: boolean
  remoteName?: string
}

function branchPresence(refs: Ref[]): { hasLocal: boolean; hasRemote: boolean; remoteName?: string } {
  const remote = refs.find((r) => r.type === 'remoteBranch')
  return {
    hasLocal: refs.some((r) => r.type === 'localBranch'),
    hasRemote: remote != null,
    remoteName: remote ? remoteNameFromRef(remote) : undefined,
  }
}

const isStashCommit = computed(
  () =>
    props.commit.refs.some((r) => r.type === 'stash') ||
    /^(WIP on|On) /.test(props.commit.subject ?? ''),
)

const commitDescription = computed(() => {
  const body = props.commit.body?.trim()
  if (!body) return ''
  return body.replace(/\s+/g, ' ')
})

const displayRefs = computed((): DisplayRef[] => {
  const byLabel = new Map<string, Ref>()
  const refsByLabel = new Map<string, Ref[]>()
  for (const ref of props.commit.refs) {
    if (ref.type === 'stash' || isHeadSymbolicRef(ref)) continue
    const label = refDisplayLabel(ref)
    const group = refsByLabel.get(label) ?? []
    group.push(ref)
    refsByLabel.set(label, group)
    const existing = byLabel.get(label)
    if (!existing || refPriority(ref) < refPriority(existing)) {
      byLabel.set(label, ref)
    }
  }
  return [...byLabel.entries()]
    .map(([label, ref]) => ({
      ref,
      ...branchPresence(refsByLabel.get(label) ?? []),
    }))
    .sort((a, b) => {
      const byPriority = refPriority(a.ref) - refPriority(b.ref)
      if (byPriority !== 0) return byPriority
      return refDisplayLabel(a.ref).localeCompare(refDisplayLabel(b.ref))
    })
})

const primaryRef = computed(() => displayRefs.value[0] ?? null)
const hiddenRefs = computed(() => displayRefs.value.slice(1))
const hiddenCount = computed(() => hiddenRefs.value.length)

const hasBranchRef = computed(() =>
  props.commit.refs.some((r) => r.type === 'localBranch' || r.type === 'remoteBranch'),
)

const tagNames = computed(() =>
  props.commit.refs
    .filter((r) => r.type === 'tag')
    .map(refDisplayLabel)
    .sort((a, b) => a.localeCompare(b)),
)

const isHovered = computed(() => hoveredSha.value === props.commit.sha)

const commitIndex = computed(() => props.commitIndex)

const isCreatingBranchHere = computed(() => {
  const creation = branchCreation.value
  if (!creation || creation.display === PENDING_BRANCH_ROW) return false
  return creation.display === props.commit.sha
})

const previewBranch = computed(() => {
  if (isCreatingBranchHere.value) return null
  // A commit that already shows a branch or tag chip keeps that chip on hover.
  if (!isHovered.value || hasBranchRef.value || tagNames.value.length > 0) return null
  const index = commitIndex.value
  if (index < 0) return null
  return findLaneBranchPreview(
    index,
    repo.graphView.commits,
    props.graphLayout,
    repo.branches,
  )
})

const isCurrentBranchRef = computed(() => primaryRef.value?.ref.isHead === true)

const branchInputRef = useTemplateRef('branchInputRef')

useBranchInputFocus(isCreatingBranchHere, branchInputRef)

const chipColor = computed(() => props.graphNode?.color ?? 'var(--color-fg-muted)')

const showConnector = computed(
  () =>
    props.graphNode != null &&
    primaryRef.value != null &&
    (primaryRef.value.ref.type === 'localBranch' || primaryRef.value.ref.type === 'remoteBranch'),
)

const connectorColor = computed((): Record<string, string> | null => {
  if (!showConnector.value || !props.graphNode) return null
  return {
    backgroundColor: props.graphNode.color,
  }
})

const REFS_RIGHT_PADDING = 8
/** Matches the `border-s-2` on commit rows; the graph overlay ignores it. */
const ROW_LEFT_BORDER = 2

/**
 * Distance from the ref chip to the node's opaque edge. Stops at the same ring
 * as the graph edges so the connector never paints inside the commit circle.
 */
const connectorWidth = computed((): number => {
  const inset = nodeEdgeEndInset(props.nodeSize, props.commit.isMerge)
  const toNode =
    REFS_RIGHT_PADDING +
    props.nodeX -
    inset -
    ROW_LEFT_PADDING -
    ROW_LEFT_BORDER
  return Math.max(
    0,
    Math.min(toNode, props.graphWidth + REFS_RIGHT_PADDING - ROW_LEFT_PADDING),
  )
})

const connectorStyle = computed((): Record<string, string> | null => {
  if (!connectorColor.value) return null
  return {
    ...connectorColor.value,
    width: `${connectorWidth.value}px`,
  }
})

const connectorOverlayStyle = computed((): Record<string, string> | null => {
  if (!connectorStyle.value) return null
  return {
    ...connectorStyle.value,
    width: `calc(100% + ${connectorStyle.value.width})`,
  }
})

const showPreviewConnector = computed(
  () => props.graphNode != null && (previewBranch.value != null || isCreatingBranchHere.value),
)

const previewConnectorStyle = computed((): Record<string, string> | null => {
  if (!showPreviewConnector.value || !props.graphNode) return null
  return {
    backgroundColor: props.graphNode.color,
    width: `${connectorWidth.value}px`,
  }
})

const previewConnectorOverlayStyle = computed((): Record<string, string> | null => {
  if (!previewConnectorStyle.value) return null
  return {
    ...previewConnectorStyle.value,
    width: `calc(100% + ${previewConnectorStyle.value.width})`,
  }
})

const nodeToBarConnectorStyle = computed((): Record<string, string> | null => {
  if (!props.graphNode) return null
  // Extend left to the node's left edge so the band passes fully behind the
  // avatar and hugs the circle. The avatar renders above in the overlay.
  const leftEdge = props.nodeX - props.nodeSize / 2
  const width = Math.max(0, props.graphWidth - leftEdge)
  return {
    backgroundColor: props.graphNode.color,
    left: `${leftEdge}px`,
    width: `${width}px`,
  }
})

function branchRefName(branch: Branch): string {
  return branch.kind === 'remote' && branch.remote ? `${branch.remote}/${branch.name}` : branch.name
}

/**
 * Branch the commit menu acts on. The checked-out branch is skipped: merging
 * or rebasing it against itself is a no-op, and its own chip menu covers it.
 */
const menuBranch = computed((): { branch: Branch; fullName: string } | null => {
  const currentId = repo.currentBranch?.id
  for (const ref of props.commit.refs) {
    if (ref.type !== 'localBranch' && ref.type !== 'remoteBranch') continue
    const branch = branchFromRef(ref, repo.branches)
    if (!branch || branch.isCurrent || branch.id === currentId) continue
    return { branch, fullName: branchRefName(branch) }
  }
  return null
})

const menu = computed<MenuItem[]>(() => {
  const items: MenuItem[] = []
  const branch = menuBranch.value
  const currentName = repo.currentBranch?.name ?? 'HEAD'
  const batch = selection.selectedShas.length > 1 && selection.selectedShas.includes(props.commit.sha)

  if (batch) {
    const count = selection.selectedShas.length
    items.push(
      {
        label: t('graph.commitMenu.cherryPickCount', { count }),
        icon: Cherry,
        onSelect: () => interactiveRebase.openCherryPick(selection.selectedShas),
      },
      {
        label: t('graph.commitMenu.squashCount', { count }),
        icon: GitMerge,
        onSelect: () => interactiveRebase.openSquash(selection.selectedShas),
      },
      {
        label: t('graph.commitMenu.rebaseSelection'),
        icon: Spline,
        onSelect: () => void rebaseSelection(),
      },
      ...(count === 2
        ? [
            {
              label: t('graph.commitMenu.compareSelection'),
              icon: GitCompare,
              onSelect: () => selection.compareSelected(),
            },
          ]
        : []),
      {
        label: t('graph.commitMenu.clearSelection'),
        onSelect: () => selection.clearMultiSelection(),
      },
      { separator: true },
    )
  }

  if (branch) {
    items.push(
      {
        label: t('graph.commitMenu.mergeBranchIntoCurrent', {
          branch: branch.fullName,
          current: currentName,
        }),
        icon: GitMerge,
        onSelect: () => void repo.runAction({ kind: 'merge', target: branch.fullName }),
      },
      {
        label: t('graph.commitMenu.rebaseCurrentOntoBranch', {
          current: currentName,
          branch: branch.fullName,
        }),
        icon: Spline,
        onSelect: () => void repo.runAction({ kind: 'rebase', target: branch.fullName }),
      },
      { separator: true },
    )
  }

  items.push(
    { label: t('graph.commitMenu.checkout'), icon: Check, onSelect: () => act('checkout-commit') },
    { label: t('graph.commitMenu.createBranch'), icon: GitBranch, onSelect: () => beginBranchHere() },
    { separator: true },
  )

  if (ui.isAdvanced) {
    if (!batch) {
      items.push({ label: t('graph.commitMenu.cherryPick'), icon: Cherry, onSelect: () => void repo.cherryPickCommit(props.commit.sha) })
    }
    items.push({ label: t('graph.commitMenu.revert'), icon: Undo2, onSelect: () => act('revert') })
  }

  items.push({
    label: t('graph.commitMenu.mergeIntoCurrent'),
    icon: GitMerge,
    children: [
      { label: t('graph.commitMenu.merge'), onSelect: () => act('merge') },
      { label: t('graph.commitMenu.squashMerge'), shortcut: '--squash', onSelect: () => mergeSquash() },
    ],
  })

  if (ui.isAdvanced) {
    items.push(
      { label: t('graph.commitMenu.rebaseFromHere'), icon: Spline, onSelect: () => act('rebase-from-here') },
      {
        label: t('graph.commitMenu.interactiveRebase'),
        icon: ListTree,
        onSelect: () => interactiveRebase.open(props.commit.sha),
      },
    )
  }

  items.push({
    label: t('graph.commitMenu.resetToHere'),
    icon: RotateCcw,
    children: [
      { label: t('graph.commitMenu.resetSoft'), shortcut: '--soft', onSelect: () => act('reset-soft') },
      { label: t('graph.commitMenu.resetMixed'), shortcut: '--mixed', onSelect: () => act('reset-mixed') },
      { label: t('graph.commitMenu.resetHard'), shortcut: '--hard', danger: true, onSelect: () => act('reset-hard') },
    ],
  })

  items.push({ separator: true })

  if (branch) {
    const worktree =
      branch.branch.kind === 'local' ? worktreeForBranch(repo, branch.branch.name) : undefined
    items.push(
      ...(worktree
        ? [
            {
              label: t('branches.worktrees.remove'),
              icon: TreePine,
              onSelect: () => void repo.removeWorktree(worktree.path),
            },
            {
              label: t('branches.worktrees.removeAndDeleteBranch'),
              icon: Trash2,
              danger: true,
              onSelect: () =>
                void repo.removeWorktreeAndDeleteBranch(worktree.path, branch.branch.name),
            },
          ]
        : [
            {
              label: t('graph.commitMenu.deleteBranch', { branch: branch.fullName }),
              icon: Trash2,
              danger: true,
              onSelect: () => deleteMenuBranch(branch),
            },
          ]),
      { separator: true },
      {
        label: t('graph.branchMenu.copyBranchName'),
        icon: Copy,
        onSelect: () => copyBranchName(branch.fullName),
      },
    )
  }

  items.push(
    { label: t('graph.commitMenu.copySha'), icon: Copy, shortcut: '⌘C', onSelect: copySha },
    ...(tagNames.value.length > 0
      ? [
          tagNames.value.length === 1
            ? {
                label: t('graph.commitMenu.copyTagName'),
                icon: TagIcon,
                onSelect: () => copyTagName(tagNames.value[0]!),
              }
            : {
                label: t('graph.commitMenu.copyTagName'),
                icon: TagIcon,
                children: tagNames.value.map((name) => ({
                  label: name,
                  onSelect: () => copyTagName(name),
                })),
              },
        ]
      : []),
    { label: t('graph.commitMenu.openOnGithub'), icon: ExternalLink, onSelect: openOnGithub },
    { separator: true },
    {
      label: t('graph.commitMenu.hideAuthor', { name: props.commit.author.name }),
      icon: EyeOff,
      onSelect: hideAuthor,
    },
  )

  if (ui.isAdvanced) {
    items.push(
      { separator: true },
      {
        label: t('graph.branchMenu.createTag'),
        icon: TagIcon,
        onSelect: () => repo.createTagAt(props.commit.sha),
      },
    )
  }

  return items
})

function beginBranchHere(): void {
  void repo.beginCreateBranch({ startPoint: props.commit.sha, sha: props.commit.sha })
}

function onBranchNameSubmit(name: string): void {
  void repo.submitBranchCreation(name)
}

function onBranchNameCancel(): void {
  selection.cancelBranchCreation()
}

function act(kind: Parameters<typeof repo.runAction>[0]['kind']): void {
  void repo.runAction({ kind, target: props.commit.sha })
}

/** Double-click target: check out the ref under the pointer, not just the primary chip. */
function checkoutRef(ref: Ref): void {
  if (selection.branchCreation) return
  if (ref.type === 'tag') {
    void repo.runAction({ kind: 'checkout-tag', target: refDisplayLabel(ref) })
    return
  }
  const branch = branchFromRef(ref, repo.branches)
  if (!branch) return
  if (branch.kind === 'remote') repo.checkoutRemoteBranch(branch)
  else repo.checkoutBranch(branch.name)
}

function checkoutPrimaryBranch(): void {
  const entry = primaryRef.value
  if (!entry) return
  checkoutRef(entry.ref)
}

function mergeSquash(): void {
  void repo.runAction({ kind: 'merge', target: props.commit.sha, meta: { squash: true } })
}

async function rebaseSelection(): Promise<void> {
  const target = await usePromptStore().prompt({
    title: t('graph.commitMenu.rebaseSelection'),
    message: t('graph.prompts.rebaseSelectionMessage'),
    placeholder: 'main',
  })
  if (!target) return
  await repo.rebaseSelectionOnto(target)
}

function copySha(): void {
  const shas =
    selection.selectedShas.length > 1 && selection.selectedShas.includes(props.commit.sha)
      ? selection.selectedShas
      : [props.commit.sha]
  void navigator.clipboard?.writeText(shas.join('\n'))
  toast.push(t('graph.toast.copiedSha'), 'info')
}

function copyBranchName(fullName: string): void {
  void navigator.clipboard?.writeText(fullName)
  toast.push(t('graph.toast.copied', { target: t('graph.copyTarget.branchName') }), 'info')
}

function copyTagName(name: string): void {
  void navigator.clipboard?.writeText(name)
  toast.push(t('graph.toast.copied', { target: t('graph.copyTarget.tagName') }), 'info')
}

function deleteMenuBranch(entry: { branch: Branch; fullName: string }): void {
  if (entry.branch.kind === 'remote') {
    void repo.runAction({
      kind: 'delete-remote-branch',
      target: entry.fullName,
      meta: entry.branch.remote ? { remote: entry.branch.remote } : undefined,
    })
    return
  }
  void repo.deleteBranch(entry.branch.name)
}

function hideAuthor(): void {
  const author = props.commit.author
  ui.hideAuthor({ key: authorKey(author), label: author.name || author.email })
}

function openOnGithub(): void {
  const remoteUrl = repo.repository?.remoteUrl ?? ''
  const url = githubCommitUrl(remoteUrl, props.commit.sha)
  if (!url) {
    toast.push(t('graph.toast.noGithubRemote'), 'error')
    return
  }
  void openExternalUrl(url)
  toast.push(t('graph.toast.openingOnGithub'), 'info')
}
</script>

<template>
  <ContextMenu :items="menu">
    <div class="relative flex h-full items-center pe-3 ps-3 text-[13px]">
      <div
        class="group/refs relative z-20 flex min-w-0 items-center gap-1 px-2 hover:z-30"
        :style="{ width: `${columnWidths.refs}px` }"
      >
        <RefChip
          v-if="primaryRef && !hasBranchRef && !isCreatingBranchHere"
          class="shrink-0 overflow-hidden"
          :ref-data="primaryRef.ref"
          :color="chipColor"
          :has-local="primaryRef.hasLocal"
          :has-remote="primaryRef.hasRemote"
        />
        <div v-if="isCreatingBranchHere" class="relative min-w-0 flex-1">
          <BranchNameChipInput
            ref="branchInputRef"
            class="min-w-0 overflow-hidden"
            :color="chipColor"
            @submit="onBranchNameSubmit"
            @cancel="onBranchNameCancel"
          />
          <div
            v-if="previewConnectorStyle"
            class="pointer-events-none absolute top-1/2 z-10 h-[2px] -translate-y-1/2 opacity-90"
            :style="{ left: '100%', ...previewConnectorStyle }"
          />
        </div>
        <div v-else-if="previewBranch" class="relative flex min-w-0 flex-1 items-center">
          <div class="w-fit min-w-0 max-w-full shrink">
            <BranchRefChip
              :ref-data="previewBranch.ref"
              :color="chipColor"
              :commit-sha="commit.sha"
              :has-local="previewBranch.hasLocal"
              :has-remote="previewBranch.hasRemote"
              :remote-name="previewBranch.remoteName"
              muted
            />
          </div>
          <div class="relative h-[2px] min-w-0 flex-1">
            <div
              v-if="previewConnectorOverlayStyle"
              class="pointer-events-none absolute top-1/2 left-0 z-10 h-[2px] -translate-y-1/2 opacity-25"
              :style="previewConnectorOverlayStyle"
            />
          </div>
        </div>
        <template v-if="hasBranchRef && primaryRef && !isCreatingBranchHere">
          <div
            class="relative flex min-w-0 flex-1 items-center gap-1"
            @dblclick.stop="checkoutPrimaryBranch()"
          >
            <!-- Hovering the chip or the badge reveals the hidden refs under the chip. -->
            <div class="group/extra flex min-w-0 items-center gap-1">
              <div class="w-fit min-w-0 max-w-full shrink">
                <BranchRefChip
                  :ref-data="primaryRef.ref"
                  :color="chipColor"
                  :commit-sha="commit.sha"
                  :has-local="primaryRef.hasLocal"
                  :has-remote="primaryRef.hasRemote"
                  :remote-name="primaryRef.remoteName"
                />
              </div>
              <span
                v-if="hiddenCount"
                class="flex h-[22px] min-w-[22px] shrink-0 cursor-default items-center justify-center rounded-md border border-[var(--color-border-strong)] bg-[var(--color-panel-raised)] px-1 text-[11px] font-semibold text-[var(--color-fg-muted)] transition-opacity group-hover/extra:opacity-0"
                :aria-label="$t('graph.commitRow.hiddenRefs', { count: hiddenCount })"
              >
                +{{ hiddenCount }}
              </span>
              <!-- The wrapper starts right under the chip so the pointer never
                   crosses an un-hovered gap on its way to the list. -->
              <div
                v-if="hiddenCount"
                class="animate-pop absolute top-full left-0 z-50 hidden w-max group-hover/extra:block"
              >
                <div
                  class="mt-1 flex min-w-max flex-col items-start gap-1 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-elevated)] p-1 shadow-xl shadow-black/50"
                >
                  <div
                    v-for="(entry, i) in hiddenRefs"
                    :key="i"
                    class="w-fit min-w-0 max-w-full"
                    @dblclick.stop="checkoutRef(entry.ref)"
                  >
                    <BranchRefChip
                      :ref-data="entry.ref"
                      :color="chipColor"
                      :commit-sha="commit.sha"
                      :has-local="entry.hasLocal"
                      :has-remote="entry.hasRemote"
                      :remote-name="entry.remoteName"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div class="relative h-[2px] min-w-0 flex-1">
              <div
                v-if="connectorOverlayStyle"
                class="pointer-events-none absolute top-1/2 left-0 z-10 h-[2px] -translate-y-1/2"
                :class="isCurrentBranchRef ? 'opacity-90' : 'opacity-40'"
                :style="connectorOverlayStyle"
              />
            </div>
          </div>
        </template>
      </div>

      <div
        class="relative z-0 flex shrink-0 items-center"
        :style="{ width: `${graphWidth}px`, height: `${rowHeight}px` }"
        aria-hidden="true"
      >
        <div
          v-if="nodeToBarConnectorStyle"
          class="pointer-events-none absolute top-1.5 bottom-1.5"
          :class="selected ? 'opacity-30' : 'opacity-8'"
          :style="nodeToBarConnectorStyle"
        />
      </div>

      <div
        class="relative flex h-full items-center gap-2 px-2"
        :class="fillColumn === 'commit' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.commit}px` }"
      >
        <div
          class="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full"
          :style="{ backgroundColor: chipColor }"
        />
        <Cherry
          v-if="commit.isCherryPick"
          :size="13"
          class="shrink-0 text-[var(--color-lane-4)]"
        />
        <span
          v-if="commit.isMerge && !isStashCommit && ui.showMergeIndicators"
          class="shrink-0 text-[var(--color-info)]"
          :title="$t('graph.commitRow.mergeCommit')"
          :aria-label="$t('graph.commitRow.mergeCommit')"
        >
          <GitMerge :size="14" />
        </span>
        <div class="min-w-0 flex-1 truncate">
          <span
            :class="
              selected
                ? 'font-medium text-[var(--color-fg)]'
                : 'text-[var(--color-fg)]/90'
            "
          >
            {{ commit.subject }}
          </span>
          <span
            v-if="commitDescription"
            class="text-[var(--color-fg-subtle)]"
            :title="commitDescription"
          >
            · {{ commitDescription }}
          </span>
        </div>
      </div>

      <div
        v-if="ui.isColumnVisible('author')"
        class="relative flex items-center justify-end gap-2 px-2"
        :class="fillColumn === 'author' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.author}px` }"
      >
        <Avatar :author="commit.author" :size="18" />
        <span class="min-w-0 truncate text-end text-[var(--color-fg-muted)]">
          {{ commit.author.name }}
        </span>
      </div>
      <span
        v-if="ui.isColumnVisible('sha')"
        class="relative truncate px-2 font-mono text-[11px] text-[var(--color-fg-subtle)]"
        :class="fillColumn === 'sha' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.sha}px` }"
      >
        {{ commit.shortSha }}
      </span>
      <span
        v-if="ui.isColumnVisible('when')"
        class="relative truncate px-2 text-end text-[11px] text-[var(--color-fg-subtle)]"
        :class="fillColumn === 'when' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.when}px` }"
      >
        {{ relativeTime(commit.date) }}
      </span>
    </div>
  </ContextMenu>
</template>
