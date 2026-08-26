import {
  ArrowRight,
  BarChart3,
  Braces,
  Cloud,
  FileCode2,
  FileSliders,
  KeyRound,
  Layers3,
  LayoutTemplate,
  Link2,
  RefreshCw,
  Route,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { PROJECT_URL } from '../../shared/site-config'
import { GitHubIcon } from '../components/GitHubIcon'
import { ProjectGitHubButton } from '../components/ProjectGitHubButton'

const features = [
  { icon: Layers3, title: '多订阅整合', text: '把多个机场订阅组合进同一份 Mihomo 配置，并保留清晰的机场前缀。' },
  { icon: RefreshCw, title: '灵活更新订阅', text: '每个机场都能选择直连或指定分流组，适配不同的订阅更新环境。' },
  { icon: FileCode2, title: '自动生成配置', text: '根据订阅与模板生成 proxy-providers、机场策略组和完整 YAML。' },
  { icon: Link2, title: '配置链接管理', text: '用独立短码发布配置，并可随时编辑、停用或重新生成链接。' },
  { icon: KeyRound, title: '访问与到期控制', text: '按需启用 Token 保护，并设置永久有效或按天自动到期。' },
  { icon: FileSliders, title: '个人分流规则', text: '添加域名、关键词、IPv4 与 IPv6 规则，拖动即可调整优先级。' },
  { icon: LayoutTemplate, title: '模板驱动', text: '自动发现兼容模板；已生成的配置使用快照，不受模板更新影响。' },
  { icon: BarChart3, title: '访问统计', text: '查看配置下载次数、响应流量、Token 失败和过期请求数据。' },
  { icon: ShieldCheck, title: '加密持久化', text: '订阅地址、访问 Token 和 YAML 快照均加密写入 Cloudflare D1。' },
]

export function HomePage() {
  useEffect(() => {
    document.title = 'Mihomo Hub · Mihomo 配置管理中心'
  }, [])

  return (
    <div className="home-shell">
      <header className="home-header">
        <Link className="brand" to="/" aria-label="Mihomo Hub 首页">
          <span className="brand-mark"><Route size={18} /></span>
          <span>Mihomo Hub</span>
        </Link>
        <ProjectGitHubButton />
      </header>

      <main>
        <section className="home-hero">
          <div className="hero-copy">
            <span className="hero-badge"><Sparkles size={14} /> 为 Mihomo 而生的配置中心</span>
            <h1>把零散订阅，整理成<br /><span>一条好用的配置链接</span></h1>
            <p>在 Cloudflare Workers 上生成、管理并发布你的 Mihomo YAML。多机场、个人规则、Token 与到期控制，都集中在一个简洁面板里。</p>
            <div className="hero-actions">
              <Link className="button button-primary hero-primary" to="/config">进入管理后台 <ArrowRight size={17} /></Link>
              <a className="button button-secondary" href={PROJECT_URL} target="_blank" rel="noreferrer"><GitHubIcon size={17} /> 查看源代码</a>
            </div>
            <div className="hero-meta"><span><Cloud size={15} /> Cloudflare Workers</span><span><Braces size={15} /> 开源部署</span><span><ShieldCheck size={15} /> 加密存储</span></div>
          </div>

          <div className="hero-visual" aria-label="Mihomo Hub 配置管理界面示意图">
            <div className="visual-glow" />
            <div className="visual-window">
              <div className="visual-toolbar"><span /><span /><span /><small>mihomo-hub / links</small></div>
              <div className="visual-body">
                <aside><span className="visual-logo"><Route size={15} /></span><i /><i /><i /></aside>
                <div className="visual-content">
                  <div className="visual-heading"><div><b>配置链接</b><small>统一管理你的 Mihomo 配置</small></div><span>＋ 创建链接</span></div>
                  <div className="visual-cards">
                    <article><span className="visual-file"><FileCode2 size={18} /></span><div><b>home.yaml</b><small>家庭网络 · 2 个订阅</small></div><em>运行中</em><code>/m/7k3m2p</code></article>
                    <article><span className="visual-file"><FileCode2 size={18} /></span><div><b>mobile.yaml</b><small>移动设备 · Token 已开启</small></div><em>运行中</em><code>/m/m8q4xz</code></article>
                  </div>
                  <div className="visual-flow"><span>订阅地址</span><i>→</i><span>模板 + 个人规则</span><i>→</i><strong>config.yaml</strong></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="home-feature-section">
          <div className="section-intro"><p className="eyebrow">ONE PLACE, FULL CONTROL</p><h2>从订阅到配置，保持简单</h2><p>不用手工维护重复的 YAML，也不用把订阅地址暴露在代码仓库里。</p></div>
          <div className="home-features">
            {features.map(({ icon: Icon, title, text }) => <article key={title}><span><Icon size={20} /></span><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <a className="brand" href={PROJECT_URL} target="_blank" rel="noreferrer"><span className="brand-mark"><Route size={18} /></span><span>Mihomo Hub</span></a>
        <p>Build your Mihomo profile with clarity.</p>
        <a className="footer-github" href={PROJECT_URL} target="_blank" rel="noreferrer" aria-label="GitHub"><GitHubIcon size={18} /></a>
      </footer>
    </div>
  )
}
