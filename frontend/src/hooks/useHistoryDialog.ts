import { useCallback, useEffect, useRef, useState } from 'react'

export interface HistoryDialogState<T> {
  name: string
  items: T[]
  loading: boolean
  error: string | null
}

export function useHistoryDialog<T>() {
  const [history, setHistory] = useState<HistoryDialogState<T> | null>(null)
  const request = useRef<AbortController | null>(null)
  const current = useRef<{ name: string; load: (signal: AbortSignal) => Promise<T[]>; errorMessage: string } | null>(null)

  const run = useCallback(() => {
    const pending = current.current
    if (!pending) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setHistory({ name: pending.name, items: [], loading: true, error: null })
    void pending.load(controller.signal).then(items => {
      if (request.current === controller && !controller.signal.aborted) {
        setHistory({ name: pending.name, items: items ?? [], loading: false, error: null })
      }
    }).catch(() => {
      if (request.current === controller && !controller.signal.aborted) {
        setHistory({ name: pending.name, items: [], loading: false, error: pending.errorMessage })
      }
    })
  }, [])

  const openHistory = useCallback((name: string, load: (signal: AbortSignal) => Promise<T[]>, errorMessage: string) => {
    current.current = { name, load, errorMessage }
    run()
  }, [run])

  const retry = useCallback(() => run(), [run])
  const closeHistory = useCallback(() => {
    request.current?.abort()
    request.current = null
    current.current = null
    setHistory(null)
  }, [])

  useEffect(() => () => {
    request.current?.abort()
    request.current = null
    current.current = null
  }, [])

  return { history, openHistory, retry, closeHistory }
}
