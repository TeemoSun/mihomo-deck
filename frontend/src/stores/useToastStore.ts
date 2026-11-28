import { create } from 'zustand'

type Kind = 'success' | 'error' | 'info'

interface Toast {
  id: number
  kind: Kind
  message: string
}

interface State {
  items: Toast[]
  add: (kind: Kind, message: string) => void
  remove: (id: number) => void
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
}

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
    add: (kind, message) => {
      const id = nextId++
      const { items, remove } = get()
      if (items.length === 4) clearTimer(items[0].id)
      timers.set(id, setTimeout(() => remove(id), 4000))
      set({ items: [...items.slice(-3), { id, kind, message }] })
    },
    success: message => get().add('success', message),
    error: message => get().add('error', message),
    info: message => get().add('info', message),
  }
})
