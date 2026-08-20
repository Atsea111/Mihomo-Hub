import { BarChart3, ChevronRight, FileSliders, Link2, LogOut, Menu, Route, Settings, Star, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import type { SiteSettings } from '../../shared/contracts'
import { api } from '../lib/api'
import { GitHubIcon } from './GitHubIcon'

interface DashboardLayoutProps {
  children: ReactNode
  onLogout: () => Promise<void>
}

const navigation = [
  { to: '/config/links', label: '链接', icon: Link2 },
  { to: '/config/analytics', label: '分析', icon: BarChart3 },
  { to: '/config/settings', label: '设置', icon: Settings },
]

const titles: Record<string, string> = {
  '/config/links': '链接',
  '/config/analytics': '分析',
  '/config/settings': '设置',
}

export function DashboardLayout({ children, onLogout }: DashboardLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [settings, setSettings] = useState<SiteSettings>({
    decoyUrl: '',
    siteTitle: 'Mihomo Hub',
    githubRepository: 'Atsea111/Mihomo-Hub',
  })
  const [stars, setStars] = useState<number | null>(null)
  const location = useLocation()
  const title = titles[location.pathname] ?? '控制台'

  useEffect(() => {
    api.settings().then(({ settings: value }) => setSettings(value)).catch(() => undefined)
    const handleSettings = (event: Event) => setSettings((event as CustomEvent<SiteSettings>).detail)
    window.addEventListener('mihomo-settings-updated', handleSettings)
    return () => window.removeEventListener('mihomo-settings-updated', handleSettings)
  }, [])

  useEffect(() => {
    document.title = `${title} · ${settings.siteTitle}`
  }, [settings.siteTitle, title])

  useEffect(() => {
    setStars(null)
    if (!settings.githubRepository) return
    const [owner, repository] = settings.githubRepository.split('/')
    if (!owner || !repository) return
    const controller = new AbortController()
    fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
      .then(async (response): Promise<{ stargazers_count?: unknown }> => {
        if (!response.ok) throw new Error('GitHub request failed')
        return response.json() as Promise<{ stargazers_count?: unknown }>
      })
      .then((data) => {
        if (typeof data.stargazers_count === 'number') setStars(data.stargazers_count)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [settings.githubRepository])

  const repositoryUrl = settings.githubRepository
    ? `https://github.com/${settings.githubRepository}`
    : ''

  return (
    <div className="dashboard-shell">
      {mobileOpen && <button className="sidebar-backdrop" aria-label="关闭导航" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-head">
          <a className="brand" href="/config/links">
            <span className="brand-mark"><Route size={18} /></span>
            <span>{settings.siteTitle}</span>
          </a>
          <button className="icon-button sidebar-close" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>

        <div className="sidebar-section-label">平台</div>
        <nav className="sidebar-nav">
          {navigation.slice(0, 2).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setMobileOpen(false)} className={({ isActive }) => isActive ? 'active' : ''}>
              <Icon size={18} /> <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-section-label">管理</div>
        <nav className="sidebar-nav">
          <NavLink to="/config/settings" onClick={() => setMobileOpen(false)} className={({ isActive }) => isActive ? 'active' : ''}>
            <Settings size={18} /> <span>设置</span>
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          <div className="account-card">
            <span className="avatar">R</span>
            <div><strong>Root</strong><small>local-admin</small></div>
          </div>
          <button className="sidebar-logout" onClick={() => void onLogout()}>
            <LogOut size={17} /> 退出登录
          </button>
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-header">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
          <FileSliders size={18} />
          <ChevronRight size={15} className="header-chevron" />
          <strong>{title}</strong>
          <span className="header-spacer" />
          {repositoryUrl ? (
            <a className="github-button" href={repositoryUrl} target="_blank" rel="noreferrer" title="在 GitHub 查看项目">
              <GitHubIcon size={17} />
              <span className="github-label">GitHub</span>
              <span className="github-stars"><Star size={13} />{stars === null ? 'Star' : stars.toLocaleString('en-US')}</span>
            </a>
          ) : (
            <NavLink className="github-button github-button-unset" to="/config/settings#github-repository" title="设置 GitHub 项目地址">
              <GitHubIcon size={17} /><span className="github-label">设置 GitHub</span>
            </NavLink>
          )}
        </header>
        <main className="dashboard-content">{children}</main>
      </div>
    </div>
  )
}
