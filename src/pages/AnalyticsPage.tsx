import { AlertTriangle, BarChart3, Clock3, Database, Download, KeyRound, Link2, LoaderCircle } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AnalyticsData } from '../../shared/contracts'
import { ApiRequestError, api } from '../lib/api'
import { formatBytes } from '../lib/utils'

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.analytics()
      .then(({ analytics }) => setData(analytics))
      .catch((caught) => setError(caught instanceof ApiRequestError ? caught.message : '统计读取失败'))
  }, [])

  const maxRequests = useMemo(() => Math.max(1, ...(data?.days.map((day) => day.successfulRequests) ?? [1])), [data])

  if (!data && !error) return <div className="center-loading"><LoaderCircle className="spin" /> 正在读取统计…</div>

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div><p className="eyebrow">ANALYTICS</p><h1>访问分析</h1><p className="muted">统计配置 YAML 的请求次数和响应流量，不代表实际代理流量。</p></div>
      </div>
      {error && <div className="page-alert">{error}</div>}
      {data && (
        <>
          <div className="metric-grid">
            <Metric icon={<Link2 />} label="配置总数" value={String(data.totals.profiles)} helper={`${data.totals.activeProfiles} 个有效`} />
            <Metric icon={<Download />} label="累计请求" value={data.totals.successfulRequests.toLocaleString()} helper="成功获取 YAML" />
            <Metric icon={<Database />} label="响应流量" value={formatBytes(data.totals.responseBytes)} helper="仅配置文件流量" />
            <Metric icon={<KeyRound />} label="Token 拒绝" value={data.totals.tokenFailures.toLocaleString()} helper={`${data.totals.expiredRequests} 次过期访问`} />
          </div>

          <section className="panel analytics-chart-panel">
            <header className="panel-header"><div><h2>最近 30 天请求</h2><p>按 UTC 日期统计成功下载次数</p></div><BarChart3 size={19} /></header>
            {data.days.length === 0 ? (
              <div className="chart-empty"><Clock3 size={24} /><p>还没有访问数据</p><small>客户端首次请求配置后，这里会出现趋势。</small></div>
            ) : (
              <div className="bar-chart">
                {data.days.map((day) => (
                  <div className="bar-column" key={day.day} title={`${day.day}: ${day.successfulRequests} 次`}>
                    <span className="bar-value">{day.successfulRequests}</span>
                    <div className="bar-track"><span style={{ height: `${Math.max(5, day.successfulRequests / maxRequests * 100)}%` }} /></div>
                    <small>{day.day.slice(5)}</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="analytics-lower-grid">
            <section className="panel">
              <header className="panel-header"><div><h2>请求排行</h2><p>累计成功请求最多的配置</p></div></header>
              <div className="ranking-list">
                {data.topProfiles.map((profile, index) => (
                  <div className="ranking-row" key={profile.id}>
                    <span className="ranking-number">{index + 1}</span>
                    <div><strong>{profile.remark || `${profile.configName}.yaml`}</strong>{profile.remark && <small>{profile.configName}.yaml</small>}</div>
                    <b>{profile.successfulRequests.toLocaleString()}</b>
                  </div>
                ))}
                {data.topProfiles.length === 0 && <p className="muted panel-empty-text">暂无配置</p>}
              </div>
            </section>
            <section className="panel analytics-note">
              <span className="note-icon"><AlertTriangle size={20} /></span>
              <div><h2>统计范围说明</h2><p>这里记录的是 `/m/短码` 返回 YAML 时产生的请求和字节数。机场节点的上传、下载和剩余流量需要连接 Mihomo Controller，第一版不采集。</p></div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function Metric({ icon, label, value, helper }: { icon: ReactNode; label: string; value: string; helper: string }) {
  return <article className="metric-card"><span className="metric-icon">{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{helper}</small></div></article>
}
