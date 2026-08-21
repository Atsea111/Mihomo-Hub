import { useState, type FormEvent } from 'react'
import { ArrowRight, LoaderCircle, LockKeyhole, Route, ShieldCheck } from 'lucide-react'
import { ApiRequestError, api } from '../lib/api'

interface LoginPageProps {
  onLoggedIn: () => void
}

export function LoginPage({ onLoggedIn }: LoginPageProps) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await api.login(password)
      onLoggedIn()
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '登录失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="login-shell">
      <header className="public-header">
        <a className="brand" href="/config" aria-label="Mihomo Hub">
          <span className="brand-mark"><Route size={18} /></span>
          <span>Mihomo Hub</span>
        </a>
        <span className="public-header-note">配置链接管理</span>
      </header>

      <main className="login-main">
        <section className="login-card" aria-labelledby="login-title">
          <div className="login-icon"><LockKeyhole size={20} /></div>
          <div>
            <p className="eyebrow">ADMIN CONSOLE</p>
            <h1 id="login-title">进入管理后台</h1>
            <p className="muted">验证站点密码后，管理配置链接与访问策略。</p>
          </div>
          <div className="login-trust">
            <ShieldCheck size={17} />
            <span><strong>私有管理入口</strong><small>密码由 Cloudflare Secret 验证</small></span>
          </div>
          <form onSubmit={submit}>
            <label htmlFor="password">站点密码</label>
            <input
              id="password"
              autoFocus
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="输入 Cloudflare Secret 中的密码"
            />
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button button-primary button-full" disabled={submitting || !password} type="submit">
              {submitting ? <LoaderCircle className="spin" size={17} /> : <>登录 <ArrowRight size={17} /></>}
            </button>
          </form>
        </section>
      </main>

      <footer className="public-footer">
        <span>Mihomo Profile Hub</span>
        <span>Cloudflare Workers</span>
      </footer>
    </div>
  )
}
