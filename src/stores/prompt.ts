import { defineStore } from 'pinia'
import { translate } from '@/locales'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

/** Three-way answer for actions that also have a "do it without committing" path. */
export type ConfirmChoice = 'yes' | 'no' | 'cancel'

export interface ChoiceOptions {
  title: string
  message: string
  yesLabel: string
  noLabel: string
  cancelLabel: string
  /** Style the alternate ("no") button as destructive. */
  alternateDanger?: boolean
}

export interface PromptOptions {
  title: string
  message?: string
  placeholder?: string
  defaultValue?: string
  confirmLabel?: string
  cancelLabel?: string
}

interface PromptState {
  open: boolean
  mode: 'confirm' | 'prompt' | 'choice'
  title: string
  message: string
  placeholder: string
  value: string
  confirmLabel: string
  alternateLabel: string
  cancelLabel: string
  danger: boolean
  alternateDanger: boolean
  resolver: ((result: boolean | string | null | ConfirmChoice) => void) | null
}

export const usePromptStore = defineStore('prompt', {
  state: (): PromptState => ({
    open: false,
    mode: 'confirm',
    title: '',
    message: '',
    placeholder: '',
    value: '',
    confirmLabel: '',
    alternateLabel: '',
    cancelLabel: '',
    danger: false,
    alternateDanger: false,
    resolver: null,
  }),
  actions: {
    confirm(options: ConfirmOptions): Promise<boolean> {
      return new Promise((resolve) => {
        // A second dialog must not orphan the previous caller's promise.
        if (this.resolver) this.cancel()
        this.open = true
        this.mode = 'confirm'
        this.title = options.title
        this.message = options.message
        this.confirmLabel = options.confirmLabel ?? translate('common.actions.confirm')
        this.cancelLabel = options.cancelLabel ?? translate('common.actions.cancel')
        this.danger = options.danger ?? false
        this.resolver = (result) => resolve(result === true)
      })
    },

    confirmChoice(options: ChoiceOptions): Promise<ConfirmChoice> {
      return new Promise((resolve) => {
        if (this.resolver) this.cancel()
        this.open = true
        this.mode = 'choice'
        this.title = options.title
        this.message = options.message
        this.confirmLabel = options.yesLabel
        this.alternateLabel = options.noLabel
        this.cancelLabel = options.cancelLabel
        this.danger = false
        this.alternateDanger = options.alternateDanger ?? false
        this.resolver = (result) =>
          resolve(result === 'yes' ? 'yes' : result === 'no' ? 'no' : 'cancel')
      })
    },

    prompt(options: PromptOptions): Promise<string | null> {
      return new Promise((resolve) => {
        // A second dialog must not orphan the previous caller's promise.
        if (this.resolver) this.cancel()
        this.open = true
        this.mode = 'prompt'
        this.title = options.title
        this.message = options.message ?? ''
        this.placeholder = options.placeholder ?? ''
        this.value = options.defaultValue ?? ''
        this.confirmLabel = options.confirmLabel ?? translate('shell.dialog.ok')
        this.cancelLabel = options.cancelLabel ?? translate('common.actions.cancel')
        this.danger = false
        this.resolver = (result) => resolve(typeof result === 'string' ? result : null)
      })
    },

    /** Answer a `confirmChoice` dialog with one of its two non-cancelling options. */
    choose(choice: 'yes' | 'no'): void {
      const resolve = this.resolver
      this.resolver = null
      this.open = false
      resolve?.(choice)
    },

    submit(): void {
      const resolve = this.resolver
      this.resolver = null
      this.open = false
      if (!resolve) return
      if (this.mode === 'confirm') resolve(true)
      else resolve(this.value.trim() || null)
    },

    cancel(): void {
      const resolve = this.resolver
      this.resolver = null
      this.open = false
      if (!resolve) return
      resolve(this.mode === 'confirm' ? false : this.mode === 'choice' ? 'cancel' : null)
    },
  },
})
