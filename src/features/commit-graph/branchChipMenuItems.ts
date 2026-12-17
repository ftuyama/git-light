import {
  Check,
  Cherry,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderGit2,
  GitBranch,
  GitCompare,
  GitMerge,
  Link as LinkIcon,
  ListTree,
  Pencil,
  RotateCcw,
  Spline,
  Star,
  Tag as TagIcon,
  Trash2,
  TreePine,
  Undo2,
  Upload,
} from '@lucide/vue'
import type { MenuItem } from '@/components/ui/menu'
import type { Branch } from '@/types/git'
import type { useRepositoryStore } from '@/stores/repository'
import { findWorktreeForBranch } from '@/lib/git/worktree'
import { useInteractiveRebaseStore } from '@/stores/interactiveRebase'
import { useToastStore } from '@/stores/toast'
import { translate } from '@/locales'
import { githubBranchUrl, githubCommitUrl } from '@shared/git/githubUrl'

type RepositoryStore = ReturnType<typeof useRepositoryStore>

export interface BranchChipMenuOptions {
  /** Commit the chip is rendered on (the branch tip for that row). */
  commitSha?: string
  /** Show power-user entries (interactive rebase, cherry pick, tags). */
  advanced?: boolean
  /** Offer Pull/Push when the branch is the checked-out one. */
  sync?: boolean
  /** Offer reset/revert of the branch tip commit. */
  history?: boolean
  /** Current graph visibility of the branch, so the menu can offer hide/show. */
  hiddenFromGraph?: boolean
  onToggleHidden?: () => void
  /** Whether this ref is kept by Solo mode. */
  soloed?: boolean
  onToggleSolo?: () => void
  /** Number of commits selected in the graph for batch actions. */
  selectedCommitCount?: number
}

/** Full ref name used for git commands: `origin/feature` for remote branches. */
function branchRefName(branch: Branch): string {
  return branch.kind === 'remote' && branch.remote ? `${branch.remote}/${branch.name}` : branch.name
}

async function copyText(text: string, targetKey: string): Promise<void> {
  const toast = useToastStore()
  if (!navigator.clipboard) {
    toast.push(translate('graph.toast.clipboardUnavailable'), 'error')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    toast.push(
      translate('graph.toast.copied', { target: translate(targetKey) }),
      'info',
    )
  } catch {
    toast.push(translate('graph.toast.copyFailed'), 'error')
  }
}

async function copyLink(url: string | null): Promise<void> {
  const toast = useToastStore()
  if (!url) {
    toast.push(translate('graph.toast.noGithubRemote'), 'error')
    return
  }
  await copyText(url, 'graph.copyTarget.link')
}

/** Remote and remote branch a local branch pushes to / pulls from. */
function syncTargetFor(
  repo: RepositoryStore,
  branch: Branch,
): { remote: string; remoteBranch: string } {
  const fallback = {
    remote: repo.repository?.remotes?.[0]?.name ?? 'origin',
    remoteBranch: branch.name,
  }
  const upstream = branch.upstream ?? ''
  const slash = upstream.indexOf('/')
  if (slash <= 0) return fallback
  const remote = upstream.slice(0, slash)
  const remoteBranch = upstream.slice(slash + 1)
  // A branch can only sync with a same-named remote branch: git refuses to
  // push elsewhere (`push.default=simple`), and pulling would merge a
  // different branch in. Ignore an inherited upstream such as origin/main.
  return remoteBranch === branch.name ? { remote, remoteBranch } : fallback
}

/** Worktree that has this local branch checked out outside the open checkout. */
export function worktreeForBranch(repo: RepositoryStore, branchName: string) {
  return findWorktreeForBranch(repo.worktrees, branchName, repo.repository?.path)
}

export function branchChipMenuItems(
  repo: RepositoryStore,
  branch: Branch,
  options: BranchChipMenuOptions = {},
): MenuItem[] {
  const fullName = branchRefName(branch)
  const sha = options.commitSha || branch.tipSha
  const currentName = repo.currentBranch?.name
  const currentLabel = currentName ?? 'HEAD'
  const remoteUrl = repo.repository?.remoteUrl ?? ''
  const isRemote = branch.kind === 'remote'
  const isCurrent = branch.isCurrent
  const isKnownBranch = repo.branches.some((b) => b.id === branch.id)
  const worktree = isRemote ? undefined : worktreeForBranch(repo, branch.name)

  const items: MenuItem[] = []
  const showSync = Boolean(options.sync && !isRemote)
  const setUpstreamAtTop = showSync
  const syncTarget = showSync ? syncTargetFor(repo, branch) : null

  if (showSync && syncTarget) {
    items.push(
      {
        label: translate('shell.toolbar.pullFf'),
        icon: Download,
        onSelect: () =>
          isCurrent
            ? void repo.runPullMode('ff')
            : void repo.runAction({
                kind: 'pull',
                target: branch.name,
                meta: syncTarget,
              }),
      },
      {
        label: translate('shell.toolbar.push'),
        icon: Upload,
        onSelect: () =>
          isCurrent
            ? void repo.runAction({ kind: 'push' })
            : void repo.runAction({
                kind: 'push',
                target: branch.name,
                meta: syncTarget,
              }),
      },
    )
  }

  if (setUpstreamAtTop) {
    items.push({
      label: translate('graph.branchMenu.setUpstream'),
      icon: LinkIcon,
      onSelect: () => void repo.setUpstream(branch.name),
    })
  }

  if (showSync) items.push({ separator: true })

  if (!isCurrent) {
    items.push({
      label: isRemote
        ? translate('graph.branchMenu.checkoutLocal')
        : translate('graph.branchMenu.checkout'),
      icon: Check,
      onSelect: () =>
        isRemote ? repo.checkoutRemoteBranch(branch) : repo.checkoutBranch(branch.name),
    })
  }

  items.push(
    {
      label: translate('graph.branchMenu.createBranch'),
      icon: GitBranch,
      onSelect: () => repo.beginCreateBranch({ startPoint: fullName, sha }),
    },
    {
      label: translate('graph.branchMenu.createWorktree'),
      icon: FolderGit2,
      onSelect: () => void repo.addWorktree(fullName),
    },
  )

  if (!isCurrent) {
    items.push(
      { separator: true },
      {
        label: translate('graph.commitMenu.mergeBranchIntoCurrent', {
          branch: fullName,
          current: currentLabel,
        }),
        icon: GitMerge,
        onSelect: () => void repo.runAction({ kind: 'merge', target: fullName }),
      },
      {
        label: translate('graph.commitMenu.rebaseCurrentOntoBranch', {
          current: currentLabel,
          branch: fullName,
        }),
        icon: Spline,
        onSelect: () => void repo.runAction({ kind: 'rebase', target: fullName }),
      },
      ...((options.selectedCommitCount ?? 0) > 1
        ? [
            {
              label: translate('graph.branchMenu.rebaseSelectionOnto', {
                count: options.selectedCommitCount,
              }),
              icon: Spline,
              onSelect: () => void repo.rebaseSelectionOnto(fullName),
            },
          ]
        : []),
    )
  }

  if (options.history && sha && !isRemote) {
    items.push(
      { separator: true },
      {
        label: translate('graph.commitMenu.resetToHere'),
        icon: RotateCcw,
        children: [
          {
            label: translate('graph.commitMenu.resetSoft'),
            shortcut: '--soft',
            onSelect: () => void repo.runAction({ kind: 'reset-soft', target: sha }),
          },
          {
            label: translate('graph.commitMenu.resetMixed'),
            shortcut: '--mixed',
            onSelect: () => void repo.runAction({ kind: 'reset-mixed', target: sha }),
          },
          {
            label: translate('graph.commitMenu.resetHard'),
            shortcut: '--hard',
            danger: true,
            onSelect: () => void repo.runAction({ kind: 'reset-hard', target: sha }),
          },
        ],
      },
      {
        label: translate('graph.commitMenu.revert'),
        icon: Undo2,
        onSelect: () => void repo.runAction({ kind: 'revert', target: sha }),
      },
    )
  }

  if (options.advanced) {
    items.push({
      label: translate('graph.branchMenu.interactiveRebaseCurrentOntoBranch', {
        current: currentLabel,
        branch: fullName,
      }),
      icon: ListTree,
      onSelect: () => useInteractiveRebaseStore().openAtBase(fullName),
    })
    if (sha && !isCurrent) {
      items.push({
        label: translate('graph.branchMenu.cherryPickTip'),
        icon: Cherry,
        onSelect: () => void repo.cherryPickCommit(sha),
      })
    }
  }

  const copyItems: MenuItem[] = [
    {
      label: translate('graph.branchMenu.copyBranchName'),
      onSelect: () => void copyText(fullName, 'graph.copyTarget.branchName'),
    },
  ]
  if (sha) {
    copyItems.push(
      {
        label: translate('graph.branchMenu.copyTipSha'),
        onSelect: () => void copyText(sha, 'graph.copyTarget.commitSha'),
      },
      {
        label: translate('graph.branchMenu.copyCommitLink'),
        onSelect: () => void copyLink(githubCommitUrl(remoteUrl, sha)),
      },
    )
  }
  copyItems.push({
    label: translate('graph.branchMenu.copyBranchLink'),
    onSelect: () => void copyLink(githubBranchUrl(remoteUrl, branch.name)),
  })

  items.push(
    { separator: true },
    { label: translate('graph.branchMenu.copy'), icon: Copy, children: copyItems },
  )

  items.push({ separator: true })

  if (!isCurrent) {
    items.push({
      label: translate('graph.branchMenu.compareWithCurrent'),
      icon: GitCompare,
      onSelect: () =>
        void repo.runAction({
          kind: 'compare-branches',
          target: fullName,
          meta: currentName ? { other: currentName } : undefined,
        }),
    })
  }

  if (!isRemote) {
    if (!setUpstreamAtTop) {
      items.push({
        label: translate('graph.branchMenu.setUpstream'),
        icon: LinkIcon,
        onSelect: () => void repo.setUpstream(branch.name),
      })
    }
    items.push({
      label: translate('graph.branchMenu.rename'),
      icon: Pencil,
      onSelect: () => void repo.renameBranch(branch.name),
    })
    if (isKnownBranch) {
      items.push({
        label: branch.isFavorite
          ? translate('graph.branchMenu.unpin')
          : translate('graph.branchMenu.pin'),
        icon: Star,
        onSelect: () => repo.toggleFavorite(branch.id),
      })
    }
  }

  if (options.advanced && sha) {
    items.push(
      { separator: true },
      {
        label: translate('graph.branchMenu.createTag'),
        icon: TagIcon,
        onSelect: () => void repo.createTagAt(sha),
      },
    )
  }

  if (!isCurrent && options.onToggleHidden) {
    items.push({
      label: translate(options.hiddenFromGraph ? 'branches.row.show' : 'branches.row.hide'),
      icon: options.hiddenFromGraph ? EyeOff : Eye,
      onSelect: options.onToggleHidden,
    })
  }

  if (options.onToggleSolo) {
    items.push({
      label: translate(options.soloed ? 'graph.branchMenu.stopSolo' : 'graph.branchMenu.solo'),
      icon: Eye,
      onSelect: options.onToggleSolo,
    })
  }

  items.push(
    { separator: true },
    ...(isRemote
      ? [
          {
            label: translate('graph.branchMenu.deleteRemote'),
            icon: Trash2,
            danger: true,
            onSelect: () =>
              void repo.runAction({
                kind: 'delete-remote-branch',
                target: fullName,
                meta: branch.remote ? { remote: branch.remote } : undefined,
              }),
          },
        ]
      : worktree
        ? [
            {
              label: translate('branches.worktrees.remove'),
              icon: TreePine,
              onSelect: () => void repo.removeWorktree(worktree.path),
            },
            {
              label: translate('branches.worktrees.removeAndDeleteBranch'),
              icon: Trash2,
              danger: true,
              onSelect: () => void repo.removeWorktreeAndDeleteBranch(worktree.path, branch.name),
            },
          ]
        : [
            {
              label: translate('graph.branchMenu.delete'),
              icon: Trash2,
              danger: true,
              onSelect: () => void repo.deleteBranch(branch.name),
            },
          ]),
  )

  return items
}
