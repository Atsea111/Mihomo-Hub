import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { DashboardLayout } from './components/DashboardLayout'
import { api } from './lib/api'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { LinksPage } from './pages/LinksPage'
import { LoginPage } from './pages/LoginPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)

  useEffect(() => {
    api.session().then(({ authenticated: value }) => setAuthenticated(value)).catch(() => setAuthenticated(false))
  }, [])

  if (authenticated === null) {
    return <div className="app-loading"><span className="brand-mark pulse" /><span>正在载入 Mihomo Hub…</span></div>
  }

  async function logout() {
    await api.logout().catch(() => undefined)
    setAuthenticated(false)
  }

  return (
    <Routes>
      <Route
        path="/config/*"
        element={authenticated ? (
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
      <Route path="*" element={<Navigate to="/config" replace />} />
    </Routes>
  )
}

