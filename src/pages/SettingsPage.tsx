import { ExternalLink, LoaderCircle, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import type { SiteSettings } from '../../shared/contracts'
import { ApiRequestError, api } from '../lib/api'
import { GitHubIcon } from '../components/GitHubIcon'

export function SettingsPage() {
  const [settings, setSettings] = useState<SiteSettings>({ decoyUrl: '', siteTitle: 'Mihomo Hub', githubRepository: 'Atsea111/Mihomo-Hub' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.settings()
      .then(({ settings: value }) => setSettings(value))
      .catch((caught) => setError(caught instanceof ApiRequestError ? caught.message : '设置读取失败'))
      .finally(() => setLoading(false))
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const result = await api.saveSettings(settings)
      setSettings(result.settings)
      window.dispatchEvent(new CustomEvent('mihomo-settings-updated', { detail: result.settings }))
      setMessage('设置已保存，导航栏和主域名跳转立即生效。')
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '设置保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack settings-page">
      <div className="page-title-row"><div><p className="eyebrow">SETTINGS</p><h1>站点设置</h1><p className="muted">管理伪装跳转和后台显示名称。</p></div></div>
      {loading ? <div className="center-loading"><LoaderCircle className="spin" /> 正在读取设置…</div> : (
        <form className="panel settings-form" onSubmit={submit}>
          <header className="panel-header"><div><h2>基础设置</h2><p>数据库设置会覆盖部署时的默认伪装地址。</p></div></header>
          {error && <div className="form-error form-error-block">{error}</div>}
          {message && <div className="form-success">{message}</div>}
          <div className="settings-field">
            <label htmlFor="site-title">站点名称</label>
            <input id="site-title" maxLength={50} value={settings.siteTitle} onChange={(event) => setSettings({ ...settings, siteTitle: event.target.value })} />
            <small>用于后台品牌显示，后续可以扩展为多用户站点名称。</small>
          </div>
          <div className="settings-field">
            <label htmlFor="decoy-url">主域名伪装跳转地址</label>
            <div className="input-with-icon"><ExternalLink size={17} /><input id="decoy-url" type="url" value={settings.decoyUrl} placeholder="https://example.com/" onChange={(event) => setSettings({ ...settings, decoyUrl: event.target.value })} /></div>
            <small>访问站点根路径 `/` 时返回 302；不能填写当前 Mihomo Hub 域名。</small>
          </div>
          <div className="settings-field" id="github-repository">
            <label htmlFor="github-repo">GitHub 项目仓库</label>
            <div className="input-with-icon"><GitHubIcon size={17} /><input id="github-repo" value={settings.githubRepository} placeholder="owner/repository" onChange={(event) => setSettings({ ...settings, githubRepository: event.target.value })} /></div>
            <small>支持填写 `owner/repository` 或完整 GitHub 地址；保存后导航栏显示项目链接和 Star 数。</small>
          </div>
          <div className="settings-security-note"><ShieldCheck size={19} /><div><strong>敏感配置不在这里保存</strong><p>后台密码和 APP_SECRET 必须继续使用 Cloudflare Workers Secrets。修改 APP_SECRET 会导致现有加密数据无法读取。</p></div></div>
          <footer className="settings-actions"><button className="button button-primary" disabled={saving}><Save size={16} />{saving ? '保存中…' : '保存设置'}</button></footer>
        </form>
      )}
    </div>
  )
}
