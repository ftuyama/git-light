<script setup lang="ts">
import { computed, inject, reactive } from 'vue'
import {
  Cloud,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Home,
  Inbox,
  MoreVertical,
  Star,
  Tag as TagIcon,
  Trash2,
  TreePine,
} from '@lucide/vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import RemoteProviderIcon from '@/components/icons/RemoteProviderIcon.vue'
import type { MenuItem } from '@/components/ui/menu'
import { remoteProviderFor, type RemoteProvider } from '@/lib/git/remoteProvider'
import { isLinkedWorktree } from '@/lib/git/worktree'
import BranchRow from './BranchRow.vue'
import SidebarVirtualList from './SidebarVirtualList.vue'
import { sortCurrentBranchFirst } from './sortBranches'
import type { BranchSidebarData } from './useBranchSidebarData'
import type { SectionKey } from '@/lib/preferences'
import { translate } from '@/locales'
import { useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'
import type { Branch, Stash, Tag, Worktree } from '@/types/git'

const props = defineProps<{
  section: SectionKey
  /** This section's own scroll viewport (owned by SidebarSection). */
  scroller?: HTMLElement | null
}>()

const data = inject<BranchSidebarData>('branchSidebarData')!
const { repo, normalizedQuery, rootBranches, groupedBranches, groupedRemoteBranches } = data
const ui = useUiStore()
const selection = useSelectionStore()

/** Row height inside a windowed section (`h-7`); windowing assumes fixed heights. */
const ROW_HEIGHT = 28

const openGroups = reactive<Record<string, boolean>>({})

/** Provider icon for each remote name shown as a group header (origin, upstream, ...). */
const remoteProviders = computed(() => {
  const providers = new Map<string, RemoteProvider>()
  for (const [name] of groupedRemoteBranches.value) {
    const provider = remoteProviderFor(repo.repository, name)
    if (provider) providers.set(name, provider)
  }
  return providers
})

function remoteGroupKey(remote: string): string {
  return `remote:${remote}`
}

function isGroupOpen(group: string): boolean {
  return openGroups[group] ?? true
}
function toggleGroup(group: string): void {
  openGroups[group] = !isGroupOpen(group)
}

type Row =
  | { kind: 'branch'; key: string; branch: Branch; depth: number }
  | {
      kind: 'group'
      key: string
      label: string
      /** Remote server header or a branch folder. */
      variant: 'remote' | 'folder'
      /** Whether the group and its branches belong to a remote. */
      remote: boolean
      /** Remote server name; set on remote headers and remote folders. */
      remoteName?: string
      group: string
      open: boolean
      branches: Branch[]
      depth: number
    }
  | { kind: 'tag'; key: string; tag: Tag }

/**
 * Header row plus the group's branches when it is open (or a search is active).
 * The rows stay a flat list so every section can share one windowing renderer.
 */
function groupRows(input: {
  key: string
  label: string
  branches: Branch[]
}): Row[] {
  const expanded = isGroupOpen(input.key) || Boolean(normalizedQuery.value)
  return [
    {
      kind: 'group',
      key: `group:${input.key}`,
      label: input.label,
      variant: 'folder',
      remote: false,
      group: input.key,
      open: isGroupOpen(input.key),
      branches: input.branches,
      depth: 0,
    },
    ...(expanded
      ? input.branches.map((branch) => ({
          kind: 'branch' as const,
          key: branch.id,
          branch,
          depth: 1,
        }))
      : []),
  ]
}

/** Remote server header followed by root branches and folder groups. */
function remoteGroupRows(remote: string, branches: Branch[]): Row[] {
  const key = remoteGroupKey(remote)
  const expanded = isGroupOpen(key) || Boolean(normalizedQuery.value)
  const header: Row = {
    kind: 'group',
    key: `group:${key}`,
    label: remote,
    variant: 'remote',
    remote: true,
    remoteName: remote,
    group: key,
    open: isGroupOpen(key),
    branches,
    depth: 0,
  }
  if (!expanded) return [header]

  const rootRows: Row[] = branches
    .filter((branch) => branch.group === '')
    .map((branch) => ({ kind: 'branch' as const, key: branch.id, branch, depth: 1 }))

  const folders = new Map<string, Branch[]>()
  for (const branch of branches) {
    if (branch.group === '') continue
    const list = folders.get(branch.group) ?? []
    list.push(branch)
    folders.set(branch.group, list)
  }

  const folderRows = [...folders.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .flatMap(([folder, folderBranches]): Row[] => {
      const folderKey = `${key}/${folder}`
      const folderExpanded = isGroupOpen(folderKey) || Boolean(normalizedQuery.value)
      return [
        {
          kind: 'group',
          key: `group:${folderKey}`,
          label: folder,
          variant: 'folder',
          remote: true,
          remoteName: remote,
          group: folderKey,
          open: isGroupOpen(folderKey),
          branches: folderBranches,
          depth: 1,
        },
        ...(folderExpanded
          ? folderBranches.map((branch) => ({
              kind: 'branch' as const,
              key: branch.id,
              branch,
              depth: 2,
            }))
          : []),
      ]
    })

  return [header, ...rootRows, ...folderRows]
}

/**
 * Every visible row of this section. Real repositories reach thousands of rows
 * here (erp: 1,703 remote branches, 775 tags), which is why the windowed
 * sections only render what fits the viewport.
 */
const rows = computed<Row[]>(() => {
  switch (props.section) {
    case 'favorites':
      return sortCurrentBranchFirst(repo.favoriteBranches).map((branch) => ({
        kind: 'branch' as const,
        key: branch.id,
        branch,
        depth: 0,
      }))
    case 'localBranches':
      return [
        ...rootBranches.value.map((branch) => ({
          kind: 'branch' as const,
          key: branch.id,
          branch,
          depth: 0,
        })),
        ...groupedBranches.value.flatMap(([group, branches]) =>
          groupRows({ key: group, label: group, branches }),
        ),
      ]
    case 'remoteBranches':
      return groupedRemoteBranches.value.flatMap(([remote, branches]) =>
        remoteGroupRows(remote, branches),
      )
    case 'tags':
      return repo.tags.map((tag) => ({ kind: 'tag' as const, key: tag.id, tag }))
    default:
      return []
  }
})

function tagMenu(tag: Tag): MenuItem[] {
  const path = repo.repository?.path
  const hidden = ui.isTagHidden(path, tag.name)
  const soloed = ui.isRefSoloed(path, `tag:${tag.name}`)
  return [
    { label: translate('branches.tags.checkout'), onSelect: () => void repo.runAction({ kind: 'checkout-tag', target: tag.name }) },
    { label: translate('branches.tags.deleteTag'), danger: true, onSelect: () => void repo.runAction({ kind: 'delete-tag', target: tag.name }) },
    { separator: true },
    {
      label: translate(hidden ? 'branches.row.show' : 'branches.row.hide'),
      icon: hidden ? Eye : EyeOff,
      onSelect: () => ui.toggleTagHidden(path, tag.name),
    },
    {
      label: translate(soloed ? 'graph.branchMenu.stopSolo' : 'graph.branchMenu.solo'),
      icon: Eye,
      onSelect: () => ui.toggleSoloRef(path, `tag:${tag.name}`),
    },
  ]
}

function stashMenu(stash: Stash): MenuItem[] {
  const ref = `stash@{${stash.index}}`
  const hidden = ui.isStashHidden(repo.repository?.path, stash.sha)
  return [
    { label: translate('common.actions.apply'), onSelect: () => void repo.runAction({ kind: 'apply-stash', target: ref }) },
    { label: translate('branches.stashes.pop'), onSelect: () => void repo.runAction({ kind: 'pop-stash', target: ref }) },
    { label: translate('branches.stashes.drop'), danger: true, onSelect: () => void repo.runAction({ kind: 'drop-stash', target: ref }) },
    { separator: true },
    {
      label: translate(hidden ? 'branches.stashes.show' : 'branches.stashes.hide'),
      icon: hidden ? Eye : EyeOff,
      onSelect: () => {
        if (!hidden && selection.selectedStash === stash.id) selection.selectStash(null)
        ui.toggleStashHidden(repo.repository?.path, stash.sha)
      },
    },
  ]
}

function groupMenu(row: Extract<Row, { kind: 'group' }>): MenuItem[] {
  if (row.remote) {
    const path = repo.repository?.path
    const remoteName = row.remoteName ?? row.label
    const hidden = ui.isRemoteHidden(path, remoteName)
    const soloed = ui.isRefSoloed(path, `remote:${remoteName}`)
    return [
      {
        label: translate(hidden ? 'branches.row.show' : 'branches.row.hide'),
        icon: hidden ? Eye : EyeOff,
        onSelect: () => ui.toggleRemoteHidden(path, remoteName),
      },
      {
        label: translate(soloed ? 'graph.branchMenu.stopSolo' : 'graph.branchMenu.solo'),
        icon: Eye,
        onSelect: () => ui.toggleSoloRef(path, `remote:${remoteName}`),
      },
    ]
  }
  const deletable = row.branches.filter((branch) => !branch.isCurrent)
  if (deletable.length === 0) {
    return [{ label: translate('branches.menu.noneToDelete'), disabled: true }]
  }
  return [
    {
      label: translate('branches.menu.deleteInFolder', {
        count: deletable.length,
        folder: row.label,
      }),
      icon: Trash2,
      danger: true,
      onSelect: () =>
        void repo.deleteBranches(
          deletable.map((branch) => branch.name),
          row.label,
        ),
    },
  ]
}

function worktreeMenu(worktree: Worktree): MenuItem[] {
  const items: MenuItem[] = [
    {
      label: translate('branches.worktrees.reveal'),
      icon: FolderOpen,
      onSelect: () => void repo.runAction({ kind: 'reveal-in-finder', target: worktree.path }),
    },
  ]
  if (!worktree.isMain) {
    items.push({
      label: translate('branches.worktrees.remove'),
      icon: Trash2,
      danger: true,
      onSelect: () => void repo.removeWorktree(worktree.path),
    })
    if (worktree.branch && worktree.branch !== 'detached HEAD' && worktree.branch !== 'bare') {
      items.push({
        label: translate('branches.worktrees.removeAndDeleteBranch'),
        icon: Trash2,
        danger: true,
        onSelect: () =>
          void repo.removeWorktreeAndDeleteBranch(worktree.path, worktree.branch),
      })
    }
  }
  return items
}
</script>

<template>
  <template v-if="section === 'tags'">
    <SidebarVirtualList v-if="rows.length" :count="rows.length" :row-height="ROW_HEIGHT" :scroller="props.scroller">
      <template #default="{ start, end }">
        <template v-for="row in rows.slice(start, end)" :key="row.key">
          <ContextMenu v-if="row.kind === 'tag'" :items="tagMenu(row.tag)">
            <div
              class="flex h-7 cursor-pointer items-center gap-2 rounded-md pe-2 ps-6 text-[13px] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]"
              @dblclick="void repo.runAction({ kind: 'checkout-tag', target: row.tag.name })"
            >
              <TagIcon :size="13" class="shrink-0 text-[var(--color-warning)]" />
              <span class="flex-1 truncate">{{ row.tag.name }}</span>
              <span class="font-mono text-[10px] text-[var(--color-fg-subtle)]">{{ row.tag.sha.slice(0, 7) }}</span>
            </div>
          </ContextMenu>
        </template>
      </template>
    </SidebarVirtualList>
    <button
      class="mx-2 mt-1 w-[calc(100%-1rem)] rounded-md px-2 py-1 text-start text-xs text-[var(--color-accent)] hover:bg-[var(--color-hover)]"
      @click="repo.createTag()"
    >
      <span aria-hidden="true">+</span> {{ $t('branches.tags.create') }}
    </button>
  </template>

  <template v-else-if="section === 'stashes'">
    <ContextMenu v-for="stash in repo.stashes" :key="stash.id" :items="stashMenu(stash)">
      <div
        class="flex h-8 cursor-pointer items-center gap-2 rounded-md pe-2 ps-6 text-[13px] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]"
        :class="ui.isStashHidden(repo.repository?.path, stash.sha) ? 'opacity-55' : ''"
      >
        <Inbox :size="13" class="text-[var(--color-info)]" />
        <div class="min-w-0 flex-1">
          <div class="truncate">{{ stash.message }}</div>
          <div class="truncate text-[10px] text-[var(--color-fg-subtle)]">
            {{ $t('branches.stashes.summary', { branch: stash.branch, count: stash.filesChanged }) }}
          </div>
        </div>
        <EyeOff
          v-if="ui.isStashHidden(repo.repository?.path, stash.sha)"
          :size="12"
          class="shrink-0 text-[var(--color-fg-subtle)]"
        />
      </div>
    </ContextMenu>
  </template>

  <template v-else-if="section === 'worktrees'">
    <ContextMenu
      v-for="worktree in repo.worktrees"
      :key="worktree.id"
      :items="worktreeMenu(worktree)"
    >
      <div
        class="flex h-8 cursor-pointer items-center gap-2 rounded-md pe-2 ps-6 text-[13px] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]"
      >
        <Home
          v-if="!isLinkedWorktree(worktree.path, repo.worktrees)"
          :size="13"
          class="shrink-0 text-[var(--color-success)]"
        />
        <TreePine v-else :size="13" class="shrink-0 text-[var(--color-success)]" />
        <div class="min-w-0 flex-1">
          <div class="truncate">{{ worktree.path }}</div>
          <div class="truncate text-[10px] text-[var(--color-fg-subtle)]">{{ worktree.branch }}</div>
        </div>
      </div>
    </ContextMenu>
  </template>

  <template v-else>
    <div
      v-if="section === 'favorites' && rows.length === 0"
      class="px-6 py-1 text-xs text-[var(--color-fg-subtle)]"
    >
      <Star :size="12" class="me-1 inline" /> {{ $t('branches.favorites.empty') }}
    </div>

    <SidebarVirtualList v-else :count="rows.length" :row-height="ROW_HEIGHT" :scroller="props.scroller">
      <template #default="{ start, end }">
        <template v-for="row in rows.slice(start, end)" :key="row.key">
          <BranchRow v-if="row.kind === 'branch'" :branch="row.branch" :depth="row.depth" :query="normalizedQuery" />

          <ContextMenu
            v-else-if="row.kind === 'group' && row.variant === 'folder'"
            :items="groupMenu(row)"
          >
            <div
              class="group/folder flex h-7 w-full items-center gap-2 rounded-md pe-1.5 text-[13px] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]"
              :style="{ paddingLeft: `${row.depth * 14 + 24}px` }"
            >
              <button
                class="focus-ring flex min-w-0 flex-1 items-center gap-2 text-start"
                @click="toggleGroup(row.group)"
              >
                <FolderOpen v-if="row.open" :size="13" class="shrink-0 text-[var(--color-fg-subtle)]" />
                <Folder v-else :size="13" class="shrink-0 text-[var(--color-fg-subtle)]" />
                <span class="flex-1 truncate text-start">{{ row.label }}</span>
              </button>
              <DropdownMenu :items="groupMenu(row)" align="end" side="bottom">
                <button
                  type="button"
                  class="focus-ring flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--color-fg-subtle)] opacity-0 transition-opacity group-hover/folder:opacity-100 hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)] focus-visible:opacity-100 data-[state=open]:opacity-100"
                  :aria-label="$t('shell.toolbar.more')"
                  :title="$t('shell.toolbar.more')"
                  @click.stop
                  @dblclick.stop
                >
                  <MoreVertical :size="14" />
                </button>
              </DropdownMenu>
            </div>
          </ContextMenu>

          <ContextMenu
            v-else-if="row.kind === 'group' && row.variant === 'remote'"
            :items="groupMenu(row)"
          >
            <button
              class="focus-ring flex h-7 w-full items-center gap-2 rounded-md pe-2 ps-6 text-[13px] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]"
              @click="toggleGroup(row.group)"
            >
              <RemoteProviderIcon
                v-if="remoteProviders.get(row.label)"
                :provider="remoteProviders.get(row.label)!"
                :size="13"
                class="shrink-0 text-[var(--color-fg-subtle)]"
              />
              <Cloud v-else :size="13" class="shrink-0 text-[var(--color-fg-subtle)]" />
              <span class="flex-1 text-start">{{ row.label }}</span>
            </button>
          </ContextMenu>
        </template>
      </template>
    </SidebarVirtualList>
  </template>
</template>
