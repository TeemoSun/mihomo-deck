import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { ApiError } from '../api/client'
import { Button, Field, Input } from '../components/ui'
import { useAuthStore } from '../stores/useAuthStore'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const login = useAuthStore(state => state.login)

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    void login(username, password).catch(reason => {
      setError(reason instanceof ApiError && reason.status === 429
        ? '尝试次数过多，请稍后再试'
        : reason instanceof ApiError && reason.status === 401
          ? '用户名或密码错误'
          : '登录失败，请检查网络连接')
    }).finally(() => setBusy(false))
  }

  return <main className="flex min-h-screen items-center justify-center bg-canvas p-5 text-text">
    <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-xl border border-border bg-surface p-8 shadow-sm">
      <div className="mb-7">
        <div aria-hidden className="mb-4 grid h-9 w-9 place-items-center rounded-lg bg-accent font-bold text-accent-contrast">M</div>
        <h1 className="text-xl font-semibold tracking-tight">登录 Mihomo Deck</h1>
        <p className="mt-1 text-sm text-text-muted">输入管理员账号以继续</p>
      </div>
      {error && <div role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</div>}
      <Field id="login-username" label="用户名">
        <Input name="username" required autoComplete="username" spellCheck={false} autoCapitalize="none" value={username} onChange={event => setUsername(event.target.value)} className="w-full" />
      </Field>
      <Field id="login-password" label="密码">
        <div className="relative">
          <Input name="password" required autoComplete="current-password" type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} className="w-full pr-10" />
          <Button type="button" variant="ghost" size="icon" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword(value => !value)} className="absolute right-0 top-0 text-text-muted">
            {showPassword ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
          </Button>
        </div>
      </Field>
      <Button type="submit" variant="primary" loading={busy} className="w-full">登录</Button>
    </form>
  </main>
}
