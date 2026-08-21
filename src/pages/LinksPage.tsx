import {
  CalendarClock,
  AlertTriangle,
  Check,
  Copy,
  Download,
  Edit3,
  FileText,
  KeyRound,
  Link2,
  LoaderCircle,
  MoreHorizontal,
  Plus,
  Power,
  Search,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ProfileDetail, ProfileStatus, ProfileSummary, TemplateInfo } from '../../shared/contracts'
import { ProfileDialog } from '../components/ProfileDialog'
import { ApiRequestError, api } from '../lib/api'
import { copyText, formatBytes, formatDate, profileDisplayUrl, profileUrl, remainingDays } from '../lib/utils'

type Filter = 'all' | ProfileStatus
type Sort = 'newest' | 'requests' | 'expiry'

const statusLabels: Record<ProfileStatus, string> = {
  active: '有效',
  expired: '已过期',
  disabled: '已停用',
}

export function LinksPage() {
  const [profiles, setProfiles] = useState<ProfileSummary[]>([])
  const [templates, setTemplates] = useState<TemplateInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('active')
  const [sort, setSort] = useState<Sort>('newest')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ProfileDetail | null>(null)
  const [editingLoading, setEditingLoading] = useState(false)
  const [copiedId, setCopiedId] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const [profileResult, templateResult] = await Promise.all([api.profiles(), api.templates()])
      setProfiles(profileResult.profiles)
      setTemplates(templateResult.templates)
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '无法读取配置链接')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const visibleProfiles = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    const result = profiles.filter((profile) => {
      const statusMatches = filter === 'all' || profile.status === filter
      const queryMatches = !normalizedQuery || [profile.configName, profile.outputFilename, profile.remark, profile.slug]
        .some((value) => value.toLocaleLowerCase().includes(normalizedQuery))
      return statusMatches && queryMatches
    })
    return result.sort((left, right) => {
      if (sort === 'requests') return right.totalRequests - left.totalRequests
      if (sort === 'expiry') {
        if (!left.expiresAt) return 1
        if (!right.expiresAt) return -1
        return new Date(left.expiresAt).getTime() - new Date(right.expiresAt).getTime()
      }
      return new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
    })
  }, [profiles, query, filter, sort])

  async function openEdit(profile: ProfileSummary) {
    setEditingLoading(true)
    setError('')
    try {
      const result = await api.profile(profile.id)
      setEditing(result.profile)
      setDialogOpen(true)
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '无法读取配置详情')
    } finally {
      setEditingLoading(false)
    }
  }

  async function toggle(profile: ProfileSummary) {
    try {
      await api.setProfileEnabled(profile.id, !profile.enabled)
      await load()
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '状态修改失败')
    }
  }

  async function remove(profile: ProfileSummary) {
    if (!window.confirm(`确定删除“${profile.remark || profile.outputFilename}”吗？该链接将立即失效。`)) return
    try {
      await api.deleteProfile(profile.id)
      await load()
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '删除失败')
    }
  }

  async function copy(profile: ProfileSummary) {
    await copyText(profileUrl(profile))
    setCopiedId(profile.id)
    window.setTimeout(() => setCopiedId(''), 1600)
  }

  function create() {
    setEditing(null)
    setDialogOpen(true)
  }

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div><p className="eyebrow">PROFILES</p><h1>配置链接</h1><p className="muted">生成并管理可直接导入 Mihomo 的 YAML 地址。</p></div>
        <button className="button button-primary" onClick={create}><Plus size={17} /> 创建链接</button>
      </div>

      <div className="toolbar">
        <div className="status-tabs" role="tablist">
          {([
            ['active', '有效'],
            ['expired', '已过期'],
            ['disabled', '已停用'],
            ['all', '全部'],
          ] as const).map(([value, label]) => (
            <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>
              {label}<span>{value === 'all' ? profiles.length : profiles.filter((profile) => profile.status === value).length}</span>
            </button>
          ))}
        </div>
        <div className="toolbar-actions">
          <label className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索备注、文件名或短码…" /></label>
          <select className="compact-select" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="newest">最近更新</option>
            <option value="requests">请求最多</option>
            <option value="expiry">即将到期</option>
          </select>
        </div>
      </div>

      <span className="sr-only" aria-live="polite">{copiedId ? '配置链接已复制' : ''}</span>

      {error && <div className="page-alert motion-message" role="alert"><span><AlertTriangle size={16} />{error}</span><button onClick={() => setError('')}>关闭</button></div>}

      {loading ? (
        <div className="profile-grid">{[1, 2, 3].map((item) => <div className="profile-card skeleton" key={item} />)}</div>
      ) : visibleProfiles.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><Link2 size={24} /></span>
          <h2>{profiles.length === 0 ? '还没有配置链接' : '没有符合条件的链接'}</h2>
          <p>{profiles.length === 0 ? '创建第一条链接，把机场订阅组合成 Mihomo 配置。' : '尝试调整状态筛选或搜索内容。'}</p>
          {profiles.length === 0 && <button className="button button-primary" onClick={create}><Plus size={16} /> 创建链接</button>}
        </div>
      ) : (
        <div className="profile-grid">
          {visibleProfiles.map((profile) => (
            <article className="profile-card" key={profile.id}>
              <div className="profile-card-head">
                <span className="file-avatar"><FileText size={19} /></span>
                <div className="profile-identity">
                  <h2>{profile.remark || profile.outputFilename}</h2>
                  {profile.remark && <p>{profile.outputFilename}</p>}
                </div>
                <span className={`status-badge status-${profile.status}`}>{statusLabels[profile.status]}</span>
              </div>

              <button className="profile-url" data-copied={copiedId === profile.id} aria-label={copiedId === profile.id ? '配置链接已复制' : '复制完整配置链接'} onClick={() => void copy(profile)} title="复制完整链接（Token 只在复制内容中显示）">
                <code>{profileDisplayUrl(profile)}</code>
                <span className="copy-indicator" aria-hidden="true">
                  <Copy className="copy-icon copy-icon-default" size={16} />
                  <Check className="copy-icon copy-icon-success" size={16} />
                </span>
              </button>

              <div className="profile-tags">
                <span>{profile.templateId}</span>
                <span>{profile.subscriptionCount} 个订阅</span>
                {profile.tokenEnabled && <span><KeyRound size={13} /> Token</span>}
              </div>

              <div className="profile-stats">
                <div><Download size={16} /><span><strong>{profile.totalRequests}</strong> 次请求</span></div>
                <div><MoreHorizontal size={16} /><span><strong>{formatBytes(profile.totalBytes)}</strong> 流量</span></div>
              </div>

              <div className="profile-meta">
                <div><span>到期时间</span><strong>{profile.expiresAt ? `${formatDate(profile.expiresAt, false)} · 剩余 ${remainingDays(profile.expiresAt)} 天` : '永不过期'}</strong></div>
                <div><span>最后访问</span><strong>{profile.lastAccessedAt ? formatDate(profile.lastAccessedAt) : '暂无访问'}</strong></div>
              </div>

              <footer className="profile-card-actions">
                <button className="text-button" disabled={editingLoading} onClick={() => void openEdit(profile)}>{editingLoading ? <LoaderCircle className="spin" size={15} /> : <Edit3 size={15} />} 编辑</button>
                <button className="text-button" onClick={() => void toggle(profile)}><Power size={15} /> {profile.enabled ? '停用' : '启用'}</button>
                <button className="text-button danger" onClick={() => void remove(profile)}><Trash2 size={15} /> 删除</button>
                <span className="profile-updated"><CalendarClock size={13} /> {formatDate(profile.updatedAt, false)}</span>
              </footer>
            </article>
          ))}
        </div>
      )}

      {dialogOpen && (
        <ProfileDialog
          profile={editing}
          templates={templates}
          onClose={() => setDialogOpen(false)}
          onSaved={() => { setDialogOpen(false); void load() }}
        />
      )}
    </div>
  )
}
