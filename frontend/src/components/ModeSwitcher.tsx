import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { useLiveStore } from '../stores/useLiveStore'
import { useToastStore } from '../stores/useToastStore'
import { ConfirmDialog, SegmentedControl } from './ui'

const modes = [
  { value: 'rule', label: '规则' },
  { value: 'global', label: '全局' },
  { value: 'direct', label: '直连' },
]

export default function ModeSwitcher({ mode, onChange }: { mode: string; onChange: (mode: string) => void }) {
  const [pending, setPending] = useState<'direct' | 'global' | null>(null)
  const [busy, setBusy] = useState(false)
  // The live store carries the WS-pushed mode (F22); fall back to the caller's
  // value until the first push arrives.
  const liveMode = useLiveStore(state => state.runMode)
  const currentMode = (liveMode || mode).toLowerCase()

  async function change(next: string) {
    setBusy(true)
    const toast = useToastStore.getState()
    try {
      await api.patchConfig({ mode: next })
      onChange(next)
      window.dispatchEvent(new CustomEvent('deck-mode', { detail: next }))
      toast.success(next === 'direct' ? '已切换为直连模式' : next === 'global' ? '已切换为全局模式' : '已切换为规则模式')
    } catch (reason) {
      toast.error(reason instanceof ApiError && reason.message ? reason.message : '切换模式失败')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <SegmentedControl
      ariaLabel="运行模式"
      items={modes}
      value={currentMode}
      disabled={busy}
      onChange={next => {
        if (busy || next === currentMode) return
        // Both modes that bypass routing rules get a confirmation (critique F11).
        if (next === 'direct' || next === 'global') setPending(next)
        else void change(next)
      }}
    />
    <ConfirmDialog
      open={pending !== null}
      onClose={() => setPending(null)}
      onConfirm={() => {
        if (pending) void change(pending)
      }}
      title={pending === 'direct' ? '切换为直连模式' : '切换为全局模式'}
      confirmLabel={pending === 'direct' ? '切换为直连' : '切换为全局'}
      danger
      busy={busy}
    >
      {pending === 'direct'
        ? '直连模式下所有流量不经代理直接连接，被墙站点将无法访问。确定继续吗？'
        : '全局模式下所有流量都经代理转发，国内站点会变慢且部分服务可能异常。确定继续吗？'}
    </ConfirmDialog>
  </>
}
