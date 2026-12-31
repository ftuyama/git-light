import { defineStore } from 'pinia'

export type ToastTone = 'info' | 'success' | 'error'

export interface Toast {
  id: number
  message: string
  tone: ToastTone
}

export interface AlertAction {
  label: string
  onClick: () => void | Promise<void>
}

/** Persistent, dismissible notice shown in a bar above the status bar. */
export interface Alert {
  title: string
  message: string
  action?: AlertAction
}

let nextId = 1

export const useToastStore = defineStore('toast', {
  state: () => ({
    toasts: [] as Toast[],
    alert: null as Alert | null,
  }),
  actions: {
    push(message: string, tone: ToastTone = 'success'): void {
      const id = nextId++
      this.toasts.push({ id, message, tone })
      setTimeout(() => this.dismiss(id), 2600)
    },
    dismiss(id: number): void {
      this.toasts = this.toasts.filter((t) => t.id !== id)
    },
    showAlert(alert: Alert): void {
      this.alert = alert
    },
    dismissAlert(): void {
      this.alert = null
    },
  },
})
