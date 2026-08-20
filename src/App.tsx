import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { DashboardLayout } from './components/DashboardLayout'
import { api } from './lib/api'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { LinksPage } from './pages/LinksPage'
import { LoginPage } from './pages/LoginPage'
import { SettingsPage } from './pages/SettingsPage'
import { HomePage } from './pages/HomePage'

export default function App() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)
  const location = useLocation()
  const requiresAuthentication = location.pathname.startsWith('/config')

  useEffect(() => {
    if (!requiresAuthentication) return
    setAuthenticated(null)
    api.session().then(({ authenticated: value }) => setAuthenticated(value)).catch(() => setAuthenticated(false))
  }, [requiresAuthentication])

  async function logout() {
    await api.logout().catch(() => undefined)
    setAuthenticated(false)
  }

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route
        path="/config/*"
        element={authenticated === null ? (
          <div className="app-loading"><span className="brand-mark pulse" /><span>正在载入 Mihomo Hub…</span></div>
        ) : authenticated ? (
          <DashboardLayout onLogout={logout}>
            <Routes>
              <Route index element={<Navigate to="links" replace />} />
              <Route path="links" element={<LinksPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="links" replace />} />
            </Routes>
          </DashboardLayout>
        ) : <LoginPage onLoggedIn={() => setAuthenticated(true)} />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
