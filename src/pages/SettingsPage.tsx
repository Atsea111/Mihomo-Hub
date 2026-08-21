import { AlertTriangle, ExternalLink, LoaderCircle, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import type { SiteSettings } from '../../shared/contracts'
import { ApiRequestError, api } from '../lib/api'

export function SettingsPage() {
  const [settings, setSettings] = useState<SiteSettings>({ decoyUrl: '', siteTitle: 'Mihomo Hub' })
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
      setMessage('设置已保存；当前页面立即生效，其他边缘实例的主页缓存会在一分钟内更新。')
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
          <header className="panel-header"><div><h2>基础设置</h2><p>伪装地址留空时显示 Mihomo Hub 项目主页。</p></div></header>
          {error && <div className="form-error form-error-block motion-message" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}
          {message && <div className="form-success motion-message" role="status"><ShieldCheck size={17} /><span>{message}</span></div>}
          <div className="settings-field">
            <label htmlFor="site-title">站点名称</label>
            <input id="site-title" maxLength={50} value={settings.siteTitle} onChange={(event) => setSettings({ ...settings, siteTitle: event.target.value })} />
            <small>用于后台品牌显示，后续可以扩展为多用户站点名称。</small>
          </div>
          <div className="settings-field">
            <label htmlFor="decoy-url">主域名伪装跳转地址</label>
            <div className="input-with-icon"><ExternalLink size={17} /><input id="decoy-url" type="url" value={settings.decoyUrl} placeholder="留空显示项目主页，或填写 https://example.com/" onChange={(event) => setSettings({ ...settings, decoyUrl: event.target.value })} /></div>
            <small>留空时访问 `/` 显示项目主页；填写外部地址后访问 `/` 返回 302 跳转。不能填写当前 Mihomo Hub 域名。</small>
          </div>
          <div className="settings-security-note"><ShieldCheck size={19} /><div><strong>敏感配置不在这里保存</strong><p>后台密码和 APP_SECRET 必须继续使用 Cloudflare Workers Secrets。修改 APP_SECRET 会导致现有加密数据无法读取。</p></div></div>
          <footer className="settings-actions"><button className="button button-primary" disabled={saving}><Save size={16} />{saving ? '保存中…' : '保存设置'}</button></footer>
        </form>
      )}
    </div>
  )
}
