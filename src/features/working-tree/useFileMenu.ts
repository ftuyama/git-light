import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Copy,
  ExternalLink,
  EyeOff,
  FileCode,
  FileDiff,
  FolderOpen,
  GitCompareArrows,
  History,
  Pencil,
  Trash2,
  UserRound,
} from '@lucide/vue'
import { save } from '@tauri-apps/plugin-dialog'
import type { MenuItem } from '@/components/ui/menu'
import type { FileStatus } from '@/types/git'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useToastStore } from '@/stores/toast'

export interface FileMenuTarget {
  path: string
  fileName: string
  directory: string
  status: FileStatus
  staged: boolean
}

/** Shared context-menu items and handlers for working-tree file rows. */
export function useFileMenu(target: MaybeRefOrGetter<FileMenuTarget>) {
  const repo = useRepositoryStore()
  const diffStore = useRepoDiffStore()
  const toast = useToastStore()
  const { t } = useI18n()

  const file = computed(() => toValue(target))
  const extension = computed(() => {
    const dot = file.value.fileName.lastIndexOf('.')
    return dot > 0 ? file.value.fileName.slice(dot + 1) : ''
  })

  const ignoreItems = computed<MenuItem[]>(() => {
    const items: MenuItem[] = [
      {
        label: t('workingTree.fileMenu.ignoreFile', { name: file.value.fileName }),
        onSelect: () => ignorePath('file'),
      },
    ]
    if (file.value.status !== 'untracked') {
      items.push({
        label: t('workingTree.fileMenu.ignoreAndStopTracking'),
        onSelect: () => ignorePath('file', true),
      })
    }
    if (file.value.directory) {
      items.push({
        label: t('workingTree.fileMenu.ignoreFolder', { folder: file.value.directory }),
        onSelect: () => ignorePath('folder'),
      })
    }
    if (extension.value) {
      items.push({
        label: t('workingTree.fileMenu.ignoreExtension', { extension: `.${extension.value}` }),
        onSelect: () => ignorePath('extension'),
      })
    }
    return items
  })

  const ignoreItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.ignore'),
    icon: EyeOff,
    children: ignoreItems.value,
  }))
  const historyItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.viewHistory'),
    icon: History,
    onSelect: () => void diffStore.openFileHistory(file.value.path),
  }))
  const blameItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.fileBlame'),
    icon: UserRound,
    onSelect: () => diffStore.openFileBlame(file.value.path, { staged: file.value.staged }),
  }))
  const openFileItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.openFile'),
    icon: FileCode,
    onSelect: openFile,
  }))
  const openInDiffToolItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.openInDiffTool'),
    icon: GitCompareArrows,
    onSelect: () =>
      void repo.runAction({
        kind: 'open-diff-tool',
        target: file.value.path,
        meta: { staged: file.value.staged },
      }),
  }))
  const openInExternalEditorItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.openInExternalEditor'),
    icon: FileCode,
    onSelect: () => void repo.runAction({ kind: 'open-in-editor', target: file.value.path }),
  }))
  const openInDefaultProgramItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.openInDefaultProgram'),
    icon: ExternalLink,
    onSelect: openFile,
  }))
  const revealItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.revealInFinder'),
    icon: FolderOpen,
    onSelect: reveal,
  }))
  const copyPathItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.copyPath'),
    icon: Copy,
    onSelect: copyPath,
  }))
  const createPatchItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.createPatch'),
    icon: FileDiff,
    onSelect: createPatch,
  }))
  const editFileItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.editFile'),
    icon: Pencil,
    onSelect: editFile,
  }))
  const deleteFileItem = computed<MenuItem>(() => ({
    label: t('workingTree.fileMenu.deleteFile'),
    icon: Trash2,
    danger: true,
    onSelect: deleteFile,
  }))

  function reveal(): void {
    if (!repo.repository) return
    void repo.runAction({
      kind: 'reveal-in-finder',
      target: `${repo.repository.path}/${file.value.path}`,
    })
  }

  function copyPath(): void {
    void navigator.clipboard?.writeText(file.value.path)
    toast.push(t('workingTree.fileMenu.pathCopied'), 'info')
  }

  function openFile(): void {
    void repo.runAction({ kind: 'open-file', target: file.value.path })
  }

  function editFile(): void {
    diffStore.openConflictEditor(file.value.path, { staged: file.value.staged })
  }

  function ignorePath(scope: 'file' | 'folder' | 'extension', stopTracking = false): void {
    void repo.runAction({
      kind: 'ignore-file',
      target: file.value.path,
      meta: { scope, ...(stopTracking ? { stopTracking: true } : {}) },
    })
  }

  async function createPatch(): Promise<void> {
    const destination = await save({
      defaultPath: `${file.value.fileName}.patch`,
      filters: [{ name: 'Patch', extensions: ['patch'] }],
    })
    if (!destination) return
    await repo.runAction({
      kind: 'create-patch',
      target: file.value.path,
      meta: { savePath: destination },
    })
  }

  function deleteFile(): void {
    void repo.runAction({ kind: 'delete-file', target: file.value.path })
  }

  return {
    ignoreItems,
    ignoreItem,
    historyItem,
    blameItem,
    openFileItem,
    openInDiffToolItem,
    openInExternalEditorItem,
    openInDefaultProgramItem,
    revealItem,
    copyPathItem,
    createPatchItem,
    editFileItem,
    deleteFileItem,
  }
}
