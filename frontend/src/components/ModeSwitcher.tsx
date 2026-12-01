import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { useToastStore } from '../stores/useToastStore'
import { ConfirmDialog, SegmentedControl } from './ui'

const modes = [
  { value: 'rule', label: '规则' },
  { value: 'global', label: '全局' },
  { value: 'direct', label: '直连' },
]

export default function ModeSwitcher({ mode, onChange }: { mode: string; onChange: (mode: string) => void }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const currentMode = mode.toLowerCase()

  async function change(next: string) {
    setBusy(true)
    const toast = useToastStore.getState()
    try {
      await api.patchConfig({ mode: next })
      onChange(next)
      window.dispatchEvent(new Event('deck-mode'))
      toast.success('模式已切换')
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
        if (next === 'direct') setConfirm(true)
        else void change(next)
      }}
    />
    <ConfirmDialog
      open={confirm}
      onClose={() => setConfirm(false)}
      onConfirm={() => change('direct')}
      title="切换为直连模式"
      danger
      busy={busy}
    >
      切换后流量将直接连接，确定继续吗？
    </ConfirmDialog>
  </>
}
