import type {
  AnalyticsData,
  ApiError,
  ProfileDetail,
  ProfileInput,
  ProfileSummary,
  SiteSettings,
  TemplateInfo,
} from '../../shared/contracts'

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: Record<string, string[]>,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        'X-Mihomo-Hub': '1',
        ...init?.headers,
      },
    })
  } catch {
    throw new ApiRequestError('无法连接到服务器，请检查网络后重试', 0)
  }
  const payload = (await response.json().catch(() => ({}))) as T & ApiError
  if (!response.ok) throw new ApiRequestError(payload.error || `请求失败 (${response.status})`, response.status, payload.details)
  return payload
}

export const api = {
  session: () => request<{ authenticated: boolean }>('/api/auth/session'),
  login: (password: string) =>
    request<{ ok: true }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  templates: () => request<{ templates: TemplateInfo[] }>('/api/templates'),
  profiles: () => request<{ profiles: ProfileSummary[] }>('/api/profiles'),
  randomSlug: (length = 6) => request<{ slug: string }>(`/api/profiles/random-slug?length=${length}`),
  profile: (id: string) => request<{ profile: ProfileDetail }>(`/api/profiles/${encodeURIComponent(id)}`),
  createProfile: (input: ProfileInput) =>
    request<{ profile: ProfileDetail }>('/api/profiles', { method: 'POST', body: JSON.stringify(input) }),
  updateProfile: (id: string, input: ProfileInput) =>
    request<{ profile: ProfileDetail }>(`/api/profiles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  setProfileEnabled: (id: string, enabled: boolean) =>
    request<{ ok: true }>(`/api/profiles/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  deleteProfile: (id: string) =>
    request<{ ok: true }>(`/api/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  analytics: () => request<{ analytics: AnalyticsData }>('/api/analytics'),
  settings: () => request<{ settings: SiteSettings }>('/api/settings'),
  saveSettings: (settings: SiteSettings) =>
    request<{ settings: SiteSettings }>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),
}
