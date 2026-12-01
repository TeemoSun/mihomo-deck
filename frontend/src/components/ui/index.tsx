import { createContext, use, useId, useLayoutEffect, useRef } from 'react'
import type { ComponentPropsWithRef, ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { LoaderCircle, Search, X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { useToastStore } from '../../stores/useToastStore'

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const control = 'h-9 min-w-0 rounded-lg border border-border bg-inset px-3 text-sm text-text placeholder:text-text-muted hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-invalid:border-danger disabled:opacity-50'

const buttonVariants = {
  primary: 'border-indigo-600 bg-indigo-600 text-white hover:border-indigo-700 hover:bg-indigo-700 dark:border-indigo-400 dark:bg-indigo-400 dark:text-slate-950 dark:hover:border-indigo-300 dark:hover:bg-indigo-300',
  secondary: 'border-border bg-surface text-text hover:bg-surface-muted',
  ghost: 'border-transparent text-text hover:bg-surface-muted',
  'danger-quiet': 'border-transparent text-danger hover:bg-danger/10',
  'danger-outline': 'border-danger/35 text-danger hover:border-danger/65 hover:bg-danger/10',
  danger: 'border-red-700 bg-red-700 text-white hover:border-red-800 hover:bg-red-800',
}

const buttonSizes = {
  sm: 'h-8 px-2.5 text-xs',
  md: 'h-9 px-3.5 text-sm',
  icon: 'h-9 w-9 min-h-9 min-w-9 p-0',
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: keyof typeof buttonVariants
  size?: keyof typeof buttonSizes
  loading?: boolean
}

export function Button({
  variant = 'secondary', size = 'md', loading = false, type = 'button',
  disabled, className, children, ...props
}: ButtonProps) {
  return <button
    {...props}
    type={type}
    disabled={disabled || loading}
    aria-busy={loading || props['aria-busy']}
    className={cn(
      'inline-flex cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-lg border font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50',
      focusRing, buttonVariants[variant], buttonSizes[size], className,
    )}
  >
    {loading && <LoaderCircle size={15} className="shrink-0 motion-safe:animate-spin" aria-hidden />}
    {children}
  </button>
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-xl border border-border-soft bg-surface', className)}>{children}</div>
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-md bg-surface-muted px-1.5 py-0.5 text-xs leading-4 text-text-muted', className)}>{children}</span>
}

export function PageHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <header className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div className="min-w-0">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-[1.75rem]">{title}</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-text-muted">{description}</p>
    </div>
    {children}
  </header>
}

const FieldContext = createContext<{ id: string; describedBy: string; invalid: boolean } | null>(null)

export function Field({ id, label, hint, error, children }: {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  children: ReactNode
}) {
  const hintId = hint ? `${id}-hint` : ''
  const errorId = error ? `${id}-error` : ''

  return <div className="space-y-1.5">
    <label htmlFor={id} className="block text-sm font-medium text-text">{label}</label>
    <FieldContext value={{ id, describedBy: [hintId, errorId].filter(Boolean).join(' '), invalid: Boolean(error) }}>
      {children}
    </FieldContext>
    {hint && <p id={hintId} className="text-xs text-text-muted">{hint}</p>}
    {error && <p id={errorId} className="text-xs text-danger">{error}</p>}
  </div>
}

function useFieldAttributes({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid }:
  Pick<ComponentPropsWithRef<'input'>, 'id' | 'aria-describedby' | 'aria-invalid'>) {
  const field = use(FieldContext)
  return {
    id: id ?? field?.id,
    'aria-describedby': [field?.describedBy, describedBy].filter(Boolean).join(' ') || undefined,
    'aria-invalid': invalid ?? (field?.invalid || undefined),
  }
}

export function Input({ className, ...props }: ComponentPropsWithRef<'input'>) {
  const field = useFieldAttributes(props)
  return <input {...props} {...field} className={cn(control, className)} />
}

export function SearchInput({ className, ...props }: ComponentPropsWithRef<'input'>) {
  return <div className={cn('relative min-w-0', className)}>
    <Search size={15} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted" />
    <Input type="search" autoComplete="off" spellCheck={false} {...props} className="w-full pl-9" />
  </div>
}

export function Select({ className, ...props }: ComponentPropsWithRef<'select'>) {
  const field = useFieldAttributes(props)
  return <select {...props} {...field} className={cn(control, 'pr-7', className)} />
}

export function Switch({ checked, onChange, label, disabled = false }: {
  checked: boolean
  onChange: (value: boolean) => void
  label: ReactNode
  disabled?: boolean
}) {
  return <label className={cn('inline-flex min-h-9 items-center gap-2 text-sm', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
    <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
    <span aria-hidden className="h-5 w-9 shrink-0 rounded-full bg-slate-500 p-0.5 peer-checked:bg-indigo-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
      <span className={cn('block h-4 w-4 rounded-full bg-white motion-safe:transition-transform', checked && 'translate-x-4')} />
    </span>
    {label}
  </label>
}

export function Meter({ value, max, label, unknown = false }: { value: number; max: number; label: string; unknown?: boolean }) {
  if (unknown || !Number.isFinite(max) || max <= 0 || !Number.isFinite(value)) {
    return <div className="space-y-1 text-xs tabular-nums">
      <div className="flex justify-between gap-2 text-text-muted"><span>{label}</span><span>总量未知</span></div>
      <div className="h-2 rounded-full bg-surface-muted" aria-hidden />
    </div>
  }

  const current = Math.min(Math.max(value, 0), max)
  const percentage = current / max * 100
  return <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={current} aria-valuetext={`${Math.round(percentage)}%`} className="space-y-1 text-xs tabular-nums">
    <div className="flex justify-between gap-2 text-text-muted"><span>{label}</span><span>{Math.round(percentage)}%</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
      <div
        className={cn('h-full rounded-full motion-safe:transition-[width]', percentage >= 90 ? 'bg-danger' : percentage >= 75 ? 'bg-warning' : 'bg-accent')}
        style={{ width: `${percentage}%` }}
      />
    </div>
  </div>
}

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

interface DialogFrameProps extends DialogProps {
  placement: 'center' | 'bottom'
  initialFocus?: RefObject<HTMLButtonElement | null>
}

function DialogFrame({ open, onClose, title, children, placement, initialFocus }: DialogFrameProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const backdropPress = useRef(false)
  const titleId = useId()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) return

    const trigger = document.activeElement
    dialog.showModal()
    initialFocus?.current?.focus()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [open, initialFocus])

  if (!open) return null

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={event => { backdropPress.current = event.target === event.currentTarget }}
      onClick={event => {
        if (backdropPress.current && event.target === event.currentTarget) onClose()
        backdropPress.current = false
      }}
      className={cn(
        'fixed max-h-[85dvh] overflow-hidden border border-border bg-surface text-text shadow-xl backdrop:bg-black/50',
        placement === 'bottom'
          ? 'inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-xl'
          : 'inset-0 m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl',
      )}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 px-5 pt-3 pb-2">
          <h2 id={titleId} className="min-w-0 break-words font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" className="shrink-0" onClick={onClose} aria-label="关闭"><X size={18} aria-hidden /></Button>
        </header>
        <div className={cn(
          'min-h-0 overflow-auto overscroll-contain px-5',
          placement === 'bottom' ? 'pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'pb-5',
        )}>{children}</div>
      </div>
    </dialog>,
    document.body,
  )
}

export function Modal(props: DialogProps) {
  return <DialogFrame {...props} placement="center" />
}

export function Drawer(props: DialogProps) {
  return <DialogFrame {...props} placement="bottom" />
}

interface ConfirmDialogProps extends DialogProps {
  onConfirm: () => void | Promise<void>
  danger?: boolean
  confirmLabel?: string
  cancelLabel?: string
  busy?: boolean
}

export function ConfirmDialog({
  onConfirm, onClose, children, danger = false,
  confirmLabel = '确认', cancelLabel = '取消', busy = false, ...props
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return <DialogFrame {...props} onClose={onClose} placement="center" initialFocus={danger ? cancelRef : undefined}>
    <div className="text-sm text-text-muted">{children}</div>
    <div className="mt-5 flex justify-end gap-2">
      <Button ref={cancelRef} onClick={onClose}>{cancelLabel}</Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={() => {
        const result = onConfirm()
        if (result) void result.then(onClose, () => {})
        else onClose()
      }}>{confirmLabel}</Button>
    </div>
  </DialogFrame>
}

interface SegmentedProps {
  value: string
  onChange: (value: string) => void
  items: readonly { value: string; label: string }[]
}

const segmentGroup = 'inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-inset p-0.5 ring-1 ring-border-soft ring-inset'

function segmentClass(selected: boolean) {
  return cn(
    'min-h-8 cursor-pointer touch-manipulation rounded-md px-2.5 py-1 text-xs whitespace-nowrap hover:bg-surface-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-50',
    focusRing,
    selected ? 'bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent' : 'text-text-muted',
  )
}

// With idBase, the caller supplies a matching panel at `${idBase}-panel-${value}`.
export function Tabs({ value, onChange, items, ariaLabel = '视图切换', idBase }: SegmentedProps & { ariaLabel?: string; idBase?: string }) {
  const selected = items.findIndex(item => item.value === value)

  return <div role="tablist" aria-label={ariaLabel} className={segmentGroup}>
    {items.map((item, index) => <button
      type="button"
      role="tab"
      id={idBase ? `${idBase}-tab-${item.value}` : undefined}
      aria-selected={selected === index}
      aria-controls={idBase ? `${idBase}-panel-${item.value}` : undefined}
      tabIndex={index === Math.max(0, selected) ? 0 : -1}
      key={item.value}
      onClick={() => onChange(item.value)}
      onKeyDown={event => {
        let next: number
        switch (event.key) {
          case 'Home': next = 0; break
          case 'End': next = items.length - 1; break
          case 'ArrowLeft': next = (index - 1 + items.length) % items.length; break
          case 'ArrowRight': next = (index + 1) % items.length; break
          default: return
        }
        event.preventDefault()
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
        onChange(items[next].value)
      }}
      className={segmentClass(selected === index)}
    >{item.label}</button>)}
  </div>
}

export function SegmentedControl({ value, onChange, items, ariaLabel, disabled }: SegmentedProps & { ariaLabel: string; disabled?: boolean }) {
  return <div role="group" aria-label={ariaLabel} className={segmentGroup}>
    {items.map(item => <button
      key={item.value}
      type="button"
      aria-pressed={value === item.value}
      disabled={disabled}
      className={segmentClass(value === item.value)}
      onClick={() => onChange(item.value)}
    >{item.label}</button>)}
  </div>
}

export function ToastContainer() {
  const items = useToastStore(state => state.items)
  const remove = useToastStore(state => state.remove)

  return <div aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-[60] max-w-[calc(100vw-2rem)] space-y-2 sm:max-w-sm">
    {items.map(toast => <div key={toast.id} className={cn(
      'pointer-events-auto flex items-center gap-2 rounded-md border border-border bg-surface py-1 pr-1 pl-4 text-sm shadow-lg',
      toast.kind === 'error' && 'border-danger/40 text-danger',
      toast.kind === 'success' && 'border-success/40 text-success',
    )}>
      <span className="min-w-0 flex-1 break-words">{toast.message}</span>
      <Button variant="ghost" size="icon" className="shrink-0" onClick={() => remove(toast.id)} aria-label="关闭通知"><X size={16} aria-hidden /></Button>
    </div>)}
  </div>
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="py-8 text-center text-sm text-text-muted">{children}</div>
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('rounded bg-surface-muted motion-safe:animate-pulse', className)} />
}
