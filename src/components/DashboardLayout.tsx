import { BarChart3, ChevronRight, FileSliders, Link2, LogOut, Menu, Route, Settings, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import type { SiteSettings } from '../../shared/contracts'
import { api } from '../lib/api'
import { ProjectGitHubButton } from './ProjectGitHubButton'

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
  })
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
    if (!mobileOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [mobileOpen])

  return (
    <div className="dashboard-shell">
      <button
        className={`sidebar-backdrop ${mobileOpen ? 'is-visible' : ''}`}
        aria-label="关闭导航"
        aria-hidden={!mobileOpen}
        tabIndex={mobileOpen ? 0 : -1}
        onClick={() => setMobileOpen(false)}
      />
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-head">
          <a className="brand" href="/" aria-label="返回主域名首页">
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
          <button className="icon-button mobile-menu" aria-label="打开导航" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
          <FileSliders size={18} />
          <ChevronRight size={15} className="header-chevron" />
          <strong>{title}</strong>
          <span className="header-spacer" />
          <ProjectGitHubButton />
        </header>
        <main className="dashboard-content">{children}</main>
      </div>
    </div>
  )
}
