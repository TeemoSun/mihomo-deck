import { create } from 'zustand'

type Kind = 'success' | 'error' | 'info'

export interface ToastAction {
  label: string
  run: () => void
}

interface Toast {
  id: number
  kind: Kind
  message: string
  /** Optional trailing action, e.g. "撤销" (undo). Never auto-dismissed away. */
  action?: ToastAction
}

interface State {
  items: Toast[]
  add: (kind: Kind, message: string, options?: { action?: ToastAction; duration?: number }) => void
  remove: (id: number) => void
  success: (message: string, options?: { action?: ToastAction; duration?: number }) => void
  error: (message: string, options?: { action?: ToastAction; duration?: number }) => void
  info: (message: string, options?: { action?: ToastAction; duration?: number }) => void
}

const DEFAULT_DURATION = 4000
const ERROR_DURATION = 10000

export const useToastStore = create<State>((set, get) => {
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  let nextId = 0

  const clearTimer = (id: number) => {
    clearTimeout(timers.get(id))
    timers.delete(id)
  }

  return {
    items: [],
    remove: id => {
      clearTimer(id)
      set(state => ({ items: state.items.filter(item => item.id !== id) }))
    },
    add: (kind, message, options) => {
      const id = nextId++
      const { items, remove } = get()
      if (items.length === 4) clearTimer(items[0].id)
      // Errors stay longer so the recovery path is readable (critique F10);
      // toasts carrying an action stay for their full duration too.
      const duration = options?.duration ?? (kind === 'error' || options?.action ? ERROR_DURATION : DEFAULT_DURATION)
      timers.set(id, setTimeout(() => remove(id), duration))
      set({ items: [...items.slice(-3), { id, kind, message, action: options?.action }] })
    },
    success: (message, options) => get().add('success', message, options),
    error: (message, options) => get().add('error', message, options),
    info: (message, options) => get().add('info', message, options),
  }
})
