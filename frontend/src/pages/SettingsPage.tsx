import { useEffect, useReducer, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Select, Switch } from '../components/ui'
import { formatBytes } from '../lib/format'
import { useAuthStore } from '../stores/useAuthStore'
import { useLiveStore } from '../stores/useLiveStore'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useToastStore } from '../stores/useToastStore'
import type { DBStats, MihomoConfig, MihomoConfigMeta, Preferences } from '../types/api'

const fields: [string, string, string[]?][] = [
  ['mode', '运行模式', ['rule', 'global', 'direct']],
  ['bind-address', '绑定地址'],
  ['mixed-port', '混合端口'],
  ['port', 'HTTP 端口'],
  ['socks-port', 'SOCKS 端口'],
  ['redir-port', '重定向端口'],
  ['tproxy-port', 'TProxy 端口'],
  ['log-level', '日志级别', ['silent', 'error', 'warning', 'info', 'debug']],
  ['find-process-mode', '进程匹配', ['always', 'strict', 'off']],
  ['geo-update-interval', 'Geo 更新间隔（小时）'],
  ['global-ua', '全局 User-Agent'],
]

const switches: [string, string][] = [
  ['allow-lan', '允许局域网'],
  ['ipv6', 'IPv6'],
  ['sniffing', '嗅探'],
  ['tcp-concurrent', 'TCP 并发'],
  ['unified-delay', '统一延迟'],
  ['geodata-mode', 'GeoData 模式'],
  ['geo-auto-update', '自动更新 Geo'],
]

const defaultReloadRequired = ['unified-delay', 'geodata-mode', 'geo-auto-update', 'geo-update-interval', 'global-ua']
const portFields = ['mixed-port', 'port', 'socks-port', 'redir-port', 'tproxy-port']
const numeric = (key: string) => portFields.includes(key) || key === 'geo-update-interval'
const fieldLabel = (key: string) =>
  fields.find(([name]) => name === key)?.[1] ?? switches.find(([name]) => name === key)?.[1] ?? key
const errorText = (reason: unknown, fallback: string) =>
  reason instanceof ApiError && reason.message ? reason.message : fallback

const labels: Record<string, string> = {
  rule: '规则',
  global: '全局',
  direct: '直连',
  silent: '静默',
  error: '错误',
  warning: '警告',
  info: '信息',
  debug: '调试',
  always: '始终',
  strict: '严格',
  off: '关闭',
  system: '系统',
  mixed: '混合',
  normal: '普通',
  light: '浅色',
  dark: '深色',
  default: '默认',
  delay: '延迟',
  name: '名称',
  active: '实时',
  history: '历史',
}

const emptyDraft = {
  delayTestUrl: '',
  delayTestTimeout: '',
  retentionDays: '',
  snapshotIntervalMin: '',
  infoNodePattern: '',
}
type Draft = typeof emptyDraft

type ConfirmState =
  | { kind: 'config'; changes: Partial<MihomoConfig> }
  | { kind: 'reload' | 'restart' | 'connections' | 'logs' | 'prune' }

const confirmationCopy = {
  config: { title: '应用内核配置', action: '应用配置', description: '配置变更可能影响当前连接。' },
  reload: { title: '重载配置', action: '重载配置', description: '内核将重新读取配置文件，当前连接可能受影响。' },
  restart: { title: '重启内核', action: '重启内核', description: '重启期间，代理服务和实时数据会短暂停止。' },
  connections: { title: '清空历史连接', action: '清空连接', description: '此操作将永久删除已记录的历史连接。' },
  logs: { title: '清空历史日志', action: '清空日志', description: '此操作将永久删除已保存的历史日志。' },
  prune: { title: '立即清理过期数据', action: '立即清理', description: '此操作将根据当前保留天数永久删除过期历史数据。' },
} satisfies Record<ConfirmState['kind'], { title: string; action: string; description: string }>

export default function SettingsPage() {
  const [original, setOriginal] = useState<MihomoConfig | null>(null)
  const [meta, setMeta] = useState<MihomoConfigMeta | null>(null)
  const [configEdits, setConfigEdits] = useState<Partial<MihomoConfig>>({})
  const [tunEdits, setTunEdits] = useState<Record<string, unknown>>({})
  const [configErrors, setConfigErrors] = useState<Record<string, string>>({})
  const [draftErrors, setDraftErrors] = useState<Record<string, string>>({})
  const [savingConfig, setSavingConfig] = useState(false)
  const [reloadPromptKeys, setReloadPromptKeys] = useState<string[] | null>(null)
  const [pendingReloadKeys, setPendingReloadKeys] = useState<string[]>([])
  const [configRevision, refreshConfig] = useReducer(n => n + 1, 0)
  const [stats, setStats] = useState<DBStats | null>(null)
  const [statsRevision, refreshStats] = useReducer(n => n + 1, 0)
  const [domain, setDomain] = useState('')
  const [dnsType, setDnsType] = useState('A')
  const [dnsResult, setDnsResult] = useState('')
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [draftEdits, setDraftEdits] = useState<Partial<Draft>>({})
  const [savingDraft, setSavingDraft] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const confirmation = confirm ? confirmationCopy[confirm.kind] : null

  const prefs = usePrefsStore(s => s.prefs)
  const savePrefs = usePrefsStore(s => s.savePrefs)
  const username = useAuthStore(s => s.user?.username)
  const logout = useAuthStore(s => s.logout)
  const status = useLiveStore(s => s.status)
  const showError = useToastStore(s => s.error)
  const showSuccess = useToastStore(s => s.success)

  const savedDraft: Draft = prefs
    ? {
        delayTestUrl: prefs.delayTestUrl,
        delayTestTimeout: String(prefs.delayTestTimeout),
        retentionDays: String(prefs.retentionDays),
        snapshotIntervalMin: String(prefs.snapshotIntervalMin),
        infoNodePattern: prefs.infoNodePattern,
      }
    : emptyDraft

  const draft = { ...savedDraft, ...draftEdits }
  const prefsDirty = Object.entries(draftEdits).some(([k, v]) => v !== savedDraft[k as keyof Draft])
  const coreDirty = Object.keys(configEdits).length > 0 || Object.keys(tunEdits).length > 0
  const blocker = useBlocker(coreDirty || prefsDirty)

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (coreDirty || prefsDirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [coreDirty, prefsDirty])

  const editDraft = (key: keyof Draft, value: string) => {
    setDraftErrors(e => {
      if (!e[key]) return e
      const next = { ...e }
      delete next[key]
      return next
    })
    setDraftEdits(edits => {
      const next = { ...edits }
      if (value === savedDraft[key]) delete next[key]
      else next[key] = value
      return next
    })
  }

  const focusFirstField = (prefix: string, errors: Record<string, string>) => {
    const firstKey = Object.keys(errors)[0]
    if (firstKey) document.getElementById(`${prefix}-${firstKey}`)?.focus()
  }

  const saveDraft = () => {
    const errors: Record<string, string> = {}
    try {
      const url = new URL(draft.delayTestUrl)
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
    } catch {
      errors.delayTestUrl = '请输入有效的 HTTP 或 HTTPS URL'
    }
    try {
      new RegExp(draft.infoNodePattern)
    } catch {
      errors.infoNodePattern = '请输入有效的正则表达式'
    }
    const timeout = Number(draft.delayTestTimeout.trim())
    const retention = Number(draft.retentionDays.trim())
    const interval = Number(draft.snapshotIntervalMin.trim())
    if (!/^\d+$/.test(draft.delayTestTimeout.trim()) || timeout < 100 || timeout > 60000) {
      errors.delayTestTimeout = '测速超时须为 100–60000 的整数'
    }
    if (!/^\d+$/.test(draft.retentionDays.trim()) || retention < 1 || retention > 3650) {
      errors.retentionDays = '保留天数须为 1–3650 的整数'
    }
    if (!/^\d+$/.test(draft.snapshotIntervalMin.trim()) || interval > 10080) {
      errors.snapshotIntervalMin = '快照间隔须为 0–10080 的整数'
    }
    setDraftErrors(errors)
    if (Object.keys(errors).length) {
      focusFirstField('pref', errors)
      return
    }
    const values = {
      ...draft,
      delayTestTimeout: timeout,
      retentionDays: retention,
      snapshotIntervalMin: interval,
    }
    const changed = Object.fromEntries(
      Object.entries(values).filter(([key, value]) => value !== prefs?.[key as keyof Draft]),
    )
    setSavingDraft(true)
    void savePrefs(changed)
      .then(() => {
        setDraftEdits({})
        showSuccess('参数已保存')
      })
      .catch(reason => showError(errorText(reason, '保存参数失败')))
      .finally(() => setSavingDraft(false))
  }

  useEffect(() => {
    const c = new AbortController()
    void api
      .configs(c.signal)
      .then(v => {
        if (!c.signal.aborted) setOriginal(v)
      })
      .catch(reason => {
        if (!c.signal.aborted) showError(errorText(reason, '加载内核配置失败'))
      })
    void api
      .configsMeta(c.signal)
      .then(v => {
        if (!c.signal.aborted) setMeta(v)
      })
      .catch(() => {})
    return () => c.abort()
  }, [configRevision, showError])

  useEffect(() => {
    const c = new AbortController()
    void api
      .stats(c.signal)
      .then(v => {
        if (!c.signal.aborted) setStats(v)
      })
      .catch(() => {
        if (!c.signal.aborted) showError('加载数据库统计失败')
      })
    return () => c.abort()
  }, [statsRevision, showError])

  const config = original && { ...original, ...configEdits }
  const oldTun = (original?.tun ?? {}) as Record<string, unknown>
  const tun = { ...oldTun, ...tunEdits }

  const change = (key: string, value: string | boolean) => {
    setConfigErrors(e => {
      if (!e[key]) return e
      const next = { ...e }
      delete next[key]
      return next
    })
    setConfigEdits(edits => {
      const next = { ...edits }
      const orig = numeric(key) ? String(original?.[key] ?? '') : original?.[key]
      if (value === orig) delete next[key]
      else next[key] = value
      return next
    })
  }

  const changeTun = (key: string, value: string | boolean) => {
    setTunEdits(edits => {
      const next = { ...edits }
      if (value === oldTun[key]) delete next[key]
      else next[key] = value
      return next
    })
  }

  const patch = (changes: Partial<MihomoConfig>) => {
    setSavingConfig(true)
    void api
      .patchConfig(changes)
      .then(res => {
        setOriginal(v => v && { ...v, ...changes })
        setConfigEdits({})
        setTunEdits({})
        setConfigErrors({})
        window.dispatchEvent(new CustomEvent('deck-mode', { detail: String(configEdits.mode ?? '') }))
        if (res?.reloadRequiredKeys?.length) {
          setPendingReloadKeys(keys => Array.from(new Set([...keys, ...res.reloadRequiredKeys])))
          setReloadPromptKeys(res.reloadRequiredKeys)
        } else {
          refreshConfig()
          showSuccess(res?.persisted ? '内核配置已应用并写入配置文件' : '内核配置已应用（仅本次运行时生效）')
        }
      })
      .catch(reason => showError(errorText(reason, '应用内核配置失败')))
      .finally(() => setSavingConfig(false))
  }

  const reloadRequiredSet = new Set(meta?.reloadRequiredKeys ?? defaultReloadRequired)
  const managedWritable = Boolean(meta?.managed && meta.writable)

  const applyConfig = () => {
    if (!original || savingConfig) return
    const changes: Partial<MihomoConfig> = {}
    const errors: Record<string, string> = {}
    for (const [key, raw] of Object.entries(configEdits)) {
      if (reloadRequiredSet.has(key) && !managedWritable) continue
      let value = raw
      if (numeric(key)) {
        const input = String(raw).trim()
        const number = Number(input)
        const port = portFields.includes(key)
        if (!/^\d+$/.test(input) || !Number.isSafeInteger(number) || (port && number > 65535)) {
          errors[key] = port ? '端口须为 0–65535 的整数' : 'Geo 更新间隔须为非负整数'
          continue
        }
        value = number
      }
      if (value !== original[key]) changes[key] = value
    }
    if (Object.keys(errors).length) {
      setConfigErrors(errors)
      focusFirstField('config', errors)
      return
    }
    setConfigErrors({})
    const tunChanges = Object.fromEntries(Object.entries(tunEdits).filter(([k, v]) => v !== oldTun[k]))
    if (Object.keys(tunChanges).length) changes.tun = tunChanges
    if (!Object.keys(changes).length) return
    const critical =
      'allow-lan' in changes ||
      'bind-address' in changes ||
      String(changes.mode ?? '').toLowerCase() === 'direct' ||
      portFields.some(k => k in changes) ||
      tun.enable !== oldTun.enable
    if (critical) setConfirm({ kind: 'config', changes })
    else patch(changes)
  }

  const runAction = (key: string, fn: () => Promise<unknown>, refresh?: () => void) => {
    if (busyAction) return
    setBusyAction(key)
    void fn()
      .then(() => {
        showSuccess('操作完成')
        refresh?.()
      })
      .catch(reason => showError(errorText(reason, '操作失败')))
      .finally(() => setBusyAction(null))
  }

  const savePref = (p: Partial<Preferences>) =>
    void savePrefs(p).catch(reason => showError(errorText(reason, '保存偏好失败')))

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader title="内核设置" description="配置 Mihomo、管理控制台偏好与历史数据" />

      <Card className="space-y-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft pb-3">
          <h2 className="font-semibold">Mihomo 内核参数</h2>
          <div className="flex flex-wrap items-center gap-2">
            {meta && (
              <Badge className={managedWritable ? '!text-success' : meta.managed ? '!text-danger' : ''}>
                {meta.managed ? (meta.writable ? '已托管 config.yaml' : '配置不可写') : '纯 API 模式'}
              </Badge>
            )}
            {coreDirty && <Badge>有未保存更改</Badge>}
          </div>
        </div>
        {meta?.managed && !meta.writable && meta.error && (
          <div role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {meta.error}
          </div>
        )}
        {meta && !meta.managed && (
          <div className="rounded-md border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
            当前为纯 API 控制模式：热更新参数仅在内存中生效，Mihomo 重启后将恢复配置文件默认值；标有「需挂载配置」的参数不支持运行时热更新，请挂载{' '}
            <code className="font-mono">config.yaml</code> 并设置 <code className="font-mono">MIHOMO_CONFIG_PATH</code> 后再修改。
          </div>
        )}
        {pendingReloadKeys.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            <span>
              以下配置已写入文件，尚未重载生效：{pendingReloadKeys.map(fieldLabel).join('、')}
            </span>
            <Button
              size="sm"
              variant="primary"
              loading={busyAction === 'inline-reload'}
              onClick={() =>
                runAction('inline-reload', () => api.reloadConfig(true), () => {
                  setPendingReloadKeys([])
                  refreshConfig()
                })
              }
            >
              立即重载生效
            </Button>
          </div>
        )}
        {config && (
          <fieldset disabled={savingConfig} className="min-w-0 space-y-5">
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
              {fields.map(([key, label, options]) => {
                const reloadOnly = reloadRequiredSet.has(key)
                const fieldDisabled = reloadOnly && !managedWritable
                return (
                  <Field
                    key={key}
                    id={`config-${key}`}
                    label={
                      reloadOnly ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>{label}</span>
                          <Badge>{managedWritable ? '需重载生效' : '需挂载配置'}</Badge>
                        </span>
                      ) : (
                        label
                      )
                    }
                    error={configErrors[key]}
                  >
                    {options ? (
                      <Select
                        className="w-full"
                        disabled={fieldDisabled}
                        value={String(config[key] ?? '').toLowerCase()}
                        onChange={e => change(key, e.target.value)}
                      >
                        {options.map(v => (
                          <option key={v} value={v}>
                            {labels[v] ?? v}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        name={`config-${key}`}
                        disabled={fieldDisabled}
                        inputMode={numeric(key) ? 'numeric' : undefined}
                        className="w-full"
                        value={String(config[key] ?? '')}
                        onChange={e => change(key, e.target.value)}
                      />
                    )}
                  </Field>
                )
              })}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-inset px-3 py-2">
              {switches.map(([key, label]) => {
                const reloadOnly = reloadRequiredSet.has(key)
                const switchDisabled = reloadOnly && !managedWritable
                return (
                  <Switch
                    key={key}
                    disabled={switchDisabled}
                    label={
                      reloadOnly ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span>{label}</span>
                          <Badge>{managedWritable ? '需重载' : '需挂载配置'}</Badge>
                        </span>
                      ) : (
                        label
                      )
                    }
                    checked={Boolean(config[key])}
                    onChange={v => change(key, v)}
                  />
                )
              })}
            </div>

            <section aria-labelledby="tun-heading" className="space-y-3 rounded-lg border border-border-soft bg-inset p-3 sm:p-4">
              <h3 id="tun-heading" className="text-sm font-semibold">TUN</h3>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {([
                  ['enable', '启用 TUN'],
                  ['auto-route', '自动路由'],
                  ['auto-detect-interface', '自动检测接口'],
                ] as const).map(([key, label]) => (
                  <Switch key={key} label={label} checked={Boolean(tun[key])} onChange={v => changeTun(key, v)} />
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ['stack', '协议栈', ['system', 'gvisor', 'mixed']],
                  ['dns-mode', 'DNS 模式', ['normal', 'fake-ip', 'redir-host']],
                ] as [string, string, string[]][]).map(([key, label, opts]) => (
                  <Field key={key} id={`tun-${key}`} label={label}>
                    <Select className="w-full" value={String(tun[key] ?? '')} onChange={e => changeTun(key, e.target.value)}>
                      {opts.map(v => (
                        <option key={v} value={v}>
                          {labels[v] ?? v}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ))}
              </div>
            </section>

            <div className="flex justify-end border-t border-border-soft pt-4">
              <Button variant="primary" loading={savingConfig} onClick={applyConfig}>应用内核配置</Button>
            </div>
          </fieldset>
        )}
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="border-b border-border-soft pb-3 font-semibold">诊断与维护</h2>
        <div className="flex flex-wrap gap-2">
          <Input
            name="dns-domain"
            aria-label="查询域名"
            className="w-full sm:w-auto sm:min-w-40 sm:flex-1"
            placeholder="输入域名…"
            value={domain}
            onChange={e => setDomain(e.target.value)}
          />
          <Select aria-label="DNS 记录类型" value={dnsType} onChange={e => setDnsType(e.target.value)}>
            {['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'HTTPS'].map(v => (
              <option key={v}>{v}</option>
            ))}
          </Select>
          <Button
            variant="secondary"
            loading={busyAction === 'dns'}
            disabled={!domain.trim()}
            onClick={() => runAction('dns', () => api.dns(domain, dnsType).then(v => setDnsResult(JSON.stringify(v, null, 2))))}
          >
            查询
          </Button>
        </div>
        {dnsResult && <pre className="max-h-72 overflow-auto rounded-lg bg-inset p-3 font-mono text-xs break-all whitespace-pre-wrap">{dnsResult}</pre>}
        <div className="flex flex-wrap gap-2 border-t border-border-soft pt-3">
          <Button variant="secondary" loading={busyAction === 'fakeip'} onClick={() => runAction('fakeip', api.flushFakeIP)}>
            清理 FakeIP 缓存
          </Button>
          <Button variant="secondary" loading={busyAction === 'dnsflush'} onClick={() => runAction('dnsflush', api.flushDNS)}>
            清理 DNS 缓存
          </Button>
          <Button variant="secondary" loading={busyAction === 'geo'} onClick={() => runAction('geo', api.updateGeo)}>
            更新 Geo 数据库
          </Button>
          <Button variant="danger-outline" loading={busyAction === 'reload'} onClick={() => setConfirm({ kind: 'reload' })}>
            重载配置
          </Button>
          <Button variant="danger-outline" loading={busyAction === 'restart'} onClick={() => setConfirm({ kind: 'restart' })}>
            重启内核
          </Button>
        </div>
      </Card>

      <Card className="space-y-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft pb-3">
          <h2 className="font-semibold">控制台与记录偏好</h2>
          {prefsDirty && <Badge>有未保存更改</Badge>}
        </div>
        {prefs && (
          <>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
              {([
                ['theme', '主题', ['system', 'light', 'dark']],
                ['proxySort', '节点排序', ['default', 'delay', 'name']],
                ['defaultConnectionsTab', '默认连接页', ['active', 'history']],
                ['logPersistLevel', '日志持久化级别', ['debug', 'info', 'warning', 'error', 'silent']],
              ] as [keyof Preferences, string, string[]][]).map(([key, label, opts]) => (
                <Field key={key} id={`pref-${key}`} label={label}>
                  <Select
                    className="w-full"
                    value={String(prefs[key])}
                    onChange={e => savePref({ [key]: e.target.value })}
                  >
                    {opts.map(v => (
                      <option key={v} value={v}>
                        {labels[v] ?? v}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
              {([
                ['delayTestUrl', '测速 URL', false],
                ['delayTestTimeout', '测速超时（毫秒）', true],
                ['retentionDays', '保留天数', true],
                ['snapshotIntervalMin', '快照间隔（分钟）', true],
              ] as [keyof Draft, string, boolean][]).map(([key, label, isNum]) => (
                <Field key={key} id={`pref-${key}`} label={label} error={draftErrors[key]}>
                  <Input
                    name={`pref-${key}`}
                    className="w-full"
                    type={isNum ? 'number' : 'url'}
                    disabled={savingDraft}
                    value={draft[key]}
                    onChange={e => editDraft(key, e.target.value)}
                  />
                </Field>
              ))}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-inset px-3 py-2">
              <Switch
                label="隐藏信息伪节点"
                checked={prefs.hideInfoNodes}
                onChange={v => savePref({ hideInfoNodes: v })}
              />
              <Switch
                label="自动刷新概览"
                checked={prefs.autoRefreshOverview}
                onChange={v => savePref({ autoRefreshOverview: v })}
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <Field id="pref-infoNodePattern" label="信息节点匹配表达式" error={draftErrors.infoNodePattern}>
                  <Input
                    name="pref-infoNodePattern"
                    className="w-full font-mono"
                    spellCheck={false}
                    disabled={savingDraft}
                    value={draft.infoNodePattern}
                    onChange={e => editDraft('infoNodePattern', e.target.value)}
                  />
                </Field>
              </div>
              <Button
                className="shrink-0 sm:mt-6"
                disabled={savingDraft}
                onClick={() => editDraft('infoNodePattern', '剩余流量|距离下次|套餐到期|官网|重置|到期|Traffic|Expire|Website')}
              >
                恢复默认表达式
              </Button>
            </div>

            <div className="flex justify-end border-t border-border-soft pt-4">
              <Button variant="primary" loading={savingDraft} disabled={!prefsDirty} onClick={saveDraft}>保存参数</Button>
            </div>
          </>
        )}
      </Card>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="min-w-0 space-y-3 p-4 sm:p-5">
          <h2 className="border-b border-border-soft pb-3 font-semibold">历史数据</h2>
          {stats && (
            <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {([
                ['数据库占用', formatBytes(stats.fileSizeBytes)], ['流量采样', stats.trafficSamples],
                ['小时汇总', stats.trafficHourly], ['历史连接', stats.connectionHistory],
                ['日志', stats.logEntries], ['测速', stats.delayHistory], ['订阅快照', stats.providerSnapshots],
              ] as const).map(([label, value]) => <div key={label} className="min-w-0 rounded-md bg-inset px-2.5 py-2">
                <dt className="text-xs text-text-muted">{label}</dt><dd className="mt-1 text-sm font-medium tabular-nums">{value}</dd>
              </div>)}
            </dl>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="danger-outline" loading={busyAction === 'prune'} onClick={() => setConfirm({ kind: 'prune' })}>
              立即清理过期数据
            </Button>
            <Button variant="danger-outline" loading={busyAction === 'connections'} onClick={() => setConfirm({ kind: 'connections' })}>
              清空历史连接
            </Button>
            <Button variant="danger-outline" loading={busyAction === 'logs'} onClick={() => setConfirm({ kind: 'logs' })}>
              清空历史日志
            </Button>
          </div>
        </Card>

        <Card className="min-w-0 space-y-3 p-4 sm:p-5">
          <h2 className="border-b border-border-soft pb-3 font-semibold">账户与安全</h2>
          <p className="text-sm text-text-muted">
            用户：{username} · 上游：{status?.connected ? '已连接' : '未连接'} · 版本：{status?.version || '未知'}
          </p>
          <p className="text-sm text-text-muted">
            修改管理员账号或密码请更新 .env 中的 AUTH_USERNAME 和 AUTH_PASSWORD，并执行{' '}
            <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-xs">docker compose up -d mihomo-deck</code>{' '}
            重建容器
          </p>
          <Button onClick={() => void logout()}>退出登录</Button>
        </Card>
      </div>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirmation?.title ?? ''}
        danger
        confirmLabel={confirmation?.action}
        onConfirm={() => {
          const current = confirm
          if (!current) return
          if (current.kind === 'config') patch(current.changes)
          if (current.kind === 'reload') {
            runAction('reload', () => api.reloadConfig(true), () => {
              setPendingReloadKeys([])
              refreshConfig()
            })
          }
          if (current.kind === 'restart') {
            runAction(
              'restart',
              async () => {
                await api.restart()
                await new Promise(resolve => setTimeout(resolve, 1500))
              },
              () => {
                setPendingReloadKeys([])
                refreshConfig()
              },
            )
          }
          if (current.kind === 'prune') runAction('prune', api.prune, refreshStats)
          if (current.kind === 'connections') runAction('connections', api.clearConnections, refreshStats)
          if (current.kind === 'logs') runAction('logs', api.clearLogs, refreshStats)
        }}
      >
        {confirmation?.description}
      </ConfirmDialog>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        danger
        title="存在未保存的更改"
        confirmLabel="离开并丢弃"
        cancelLabel="留在当前页"
      >
        离开此页面将丢弃尚未保存的内核配置或偏好更改。
      </ConfirmDialog>

      <Modal
        open={reloadPromptKeys !== null}
        onClose={() => {
          if (!busyAction) setReloadPromptKeys(null)
        }}
        title="配置已写入文件，需重载生效"
      >
        <div className="space-y-4 text-sm">
          <p className="text-text-muted">
            以下配置项已写入 <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-xs">{meta?.path || 'config.yaml'}</code>
            ，但 Mihomo 热更新接口不会即时应用它们：
          </p>
          <div className="flex flex-wrap gap-1.5">
            {reloadPromptKeys?.map(key => <Badge key={key}>{fieldLabel(key)}</Badge>)}
          </div>
          <p className="text-text-muted">
            推荐点击「立即重载配置」，内核会在进程内重新读取配置文件使之立即生效；如需彻底重初始化内核，可选择「重启内核」。
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="ghost" disabled={Boolean(busyAction)} onClick={() => setReloadPromptKeys(null)}>
              稍后生效
            </Button>
            <Button
              variant="danger"
              loading={busyAction === 'prompt-restart'}
              disabled={Boolean(busyAction && busyAction !== 'prompt-restart')}
              onClick={() => {
                setBusyAction('prompt-restart')
                void api
                  .restart()
                  .then(async () => {
                    await new Promise(resolve => setTimeout(resolve, 1500))
                    setPendingReloadKeys([])
                    setReloadPromptKeys(null)
                    refreshConfig()
                    showSuccess('内核已重启，新配置已生效')
                  })
                  .catch(reason => showError(errorText(reason, '重启内核失败')))
                  .finally(() => setBusyAction(null))
              }}
            >
              重启内核
            </Button>
            <Button
              variant="primary"
              loading={busyAction === 'prompt-reload'}
              disabled={Boolean(busyAction && busyAction !== 'prompt-reload')}
              onClick={() => {
                setBusyAction('prompt-reload')
                void api
                  .reloadConfig(true)
                  .then(() => {
                    setPendingReloadKeys([])
                    setReloadPromptKeys(null)
                    refreshConfig()
                    showSuccess('配置已重载并生效')
                  })
                  .catch(reason => showError(errorText(reason, '重载配置失败')))
                  .finally(() => setBusyAction(null))
              }}
            >
              立即重载配置
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
