import {
  CalendarClock,
  ChevronDown,
  FileText,
  KeyRound,
  Link2,
  LoaderCircle,
  Plus,
  RefreshCw,
  Route,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { RULE_TYPES, type CustomRuleInput, type ProfileDetail, type ProfileInput, type SubscriptionInput, type TemplateInfo } from '../../shared/contracts'
import { reservedPathReason } from '../../shared/reserved-paths'
import { ApiRequestError, api } from '../lib/api'
import { randomSlug, randomToken, remainingDays } from '../lib/utils'

interface ProfileDialogProps {
  profile: ProfileDetail | null
  templates: TemplateInfo[]
  onClose: () => void
  onSaved: () => void
}

function blankInput(templates: TemplateInfo[]): ProfileInput {
  return {
    configName: '',
    remark: '',
    templateId: templates.find((template) => template.compatible)?.id ?? 'config.yaml',
    slug: randomSlug(),
    tokenEnabled: true,
    token: randomToken(),
    expirationMode: 'never',
    expirationDays: 30,
    subscriptions: [{ name: '机场1', url: '' }],
    customRules: [],
  }
}

function inputFromProfile(profile: ProfileDetail): ProfileInput {
  return {
    configName: profile.configName,
    remark: profile.remark,
    templateId: profile.templateId,
    slug: profile.slug,
    tokenEnabled: profile.tokenEnabled,
    token: profile.token,
    expirationMode: profile.expirationMode,
    expirationDays: profile.expiresAt ? Math.max(1, remainingDays(profile.expiresAt) ?? 30) : 30,
    subscriptions: profile.subscriptions,
    customRules: profile.customRules,
  }
}

export function ProfileDialog({ profile, templates, onClose, onSaved }: ProfileDialogProps) {
  const [form, setForm] = useState<ProfileInput>(() => profile ? inputFromProfile(profile) : blankInput(templates))
  const [error, setError] = useState('')
  const [details, setDetails] = useState<Record<string, string[]>>({})
  const [saving, setSaving] = useState(false)
  const [randomizing, setRandomizing] = useState(false)

  useEffect(() => {
    setForm(profile ? inputFromProfile(profile) : blankInput(templates))
    setError('')
    setDetails({})
    if (profile) return
    let cancelled = false
    api.randomSlug()
      .then(({ slug }) => {
        if (!cancelled) setForm((current) => ({ ...current, slug }))
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [profile, templates])

  async function replaceWithRandomSlug() {
    setRandomizing(true)
    setError('')
    setDetails({})
    try {
      const { slug } = await api.randomSlug()
      setForm((current) => ({ ...current, slug }))
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : '随机短码生成失败')
    } finally {
      setRandomizing(false)
    }
  }

  const template = useMemo(
    () => templates.find((candidate) => candidate.id === form.templateId) ?? templates[0],
    [form.templateId, templates],
  )
  const defaultPolicy = template?.policies.includes('🌍 大陆外') ? '🌍 大陆外' : template?.policies[0] ?? '直连'
  const slugReservation = reservedPathReason(form.slug)
  const slugWarning = slugReservation === 'system'
    ? '这个短码是系统保留路径，请换一个。'
    : slugReservation === 'weak'
      ? '这个短码过于常见，容易被猜到，请换一个。'
      : ''

  function updateSubscription(index: number, update: Partial<SubscriptionInput>) {
    setForm((current) => ({
      ...current,
      subscriptions: current.subscriptions.map((subscription, position) => position === index ? { ...subscription, ...update } : subscription),
    }))
  }

  function updateRule(index: number, update: Partial<CustomRuleInput>) {
    setForm((current) => ({
      ...current,
      customRules: current.customRules.map((rule, position) => position === index ? { ...rule, ...update } : rule),
    }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (slugWarning) {
      setError('请更换配置短码')
      setDetails({ slug: [slugWarning] })
      return
    }
    setSaving(true)
    setError('')
    setDetails({})
    try {
      if (profile) await api.updateProfile(profile.id, form)
      else await api.createProfile(form)
      onSaved()
    } catch (caught) {
      if (caught instanceof ApiRequestError) {
        setError(caught.message)
        setDetails(caught.details ?? {})
      } else {
        setError('保存配置失败，请稍后重试')
      }
    } finally {
      setSaving(false)
    }
  }

  const detailMessages = Object.values(details).flat()

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
        <header className="dialog-header">
          <div>
            <p className="eyebrow">CONFIGURATION PROFILE</p>
            <h2 id="profile-dialog-title">{profile ? '编辑配置链接' : '创建配置链接'}</h2>
            <p className="muted">填写订阅信息，生成可直接导入 Mihomo 的 YAML 地址。</p>
          </div>
          <button className="icon-button" type="button" aria-label="关闭" onClick={onClose}><X size={19} /></button>
        </header>

        <form onSubmit={submit}>
          <div className="dialog-body">
            <FormSection number="1" title="配置文件名" description="用于后台显示和 YAML 响应文件名。" icon={<FileText size={18} />}>
              <label>文件名<span className="required">*</span></label>
              <div className="suffix-input">
                <input aria-invalid={Boolean(details.configName)} value={form.configName} maxLength={80} placeholder="例如：home" onChange={(event) => setForm({ ...form, configName: event.target.value })} />
                <span>.yaml</span>
              </div>
              {details.configName?.[0] && <small className="field-warning" role="alert">{details.configName[0]}</small>}
            </FormSection>

            <FormSection number="2" title="备注" description="仅供后台查找和区分，不会写入配置文件。" icon={<FileText size={18} />}>
              <label>备注</label>
              <textarea rows={2} maxLength={200} value={form.remark} placeholder="例如：家里 OpenWrt 使用" onChange={(event) => setForm({ ...form, remark: event.target.value })} />
              <small className="field-counter">{form.remark.length}/200</small>
            </FormSection>

            <FormSection number="3" title="配置模板" description="仓库模板更新不会自动改变已经生成的配置。" icon={<ChevronDown size={18} />}>
              <label>模板<span className="required">*</span></label>
              <select aria-invalid={Boolean(details.templateId)} value={form.templateId} onChange={(event) => setForm({ ...form, templateId: event.target.value })}>
                {templates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id} disabled={!candidate.compatible}>
                    {candidate.name}{candidate.compatible ? '' : '（缺少生成标记）'}
                  </option>
                ))}
              </select>
              {details.templateId?.[0] && <small className="field-warning" role="alert">{details.templateId[0]}</small>}
            </FormSection>

            <FormSection number="4" title="机场订阅" description="默认一组，最多添加 10 个机场；名称不能重复。" icon={<Link2 size={18} />}>
              <div className="repeat-list">
                {form.subscriptions.map((subscription, index) => (
                  <div className="repeat-card" key={index}>
                    <div className="repeat-card-head">
                      <strong>订阅 {index + 1}</strong>
                      {form.subscriptions.length > 1 && (
                        <button className="text-button danger" type="button" onClick={() => setForm({ ...form, subscriptions: form.subscriptions.filter((_, position) => position !== index) })}>
                          <Trash2 size={15} /> 删除
                        </button>
                      )}
                    </div>
                    <div className="two-column">
                      <div>
                        <label>机场名称</label>
                        <input aria-invalid={Boolean(details[`subscriptions.${index}.name`])} value={subscription.name} maxLength={40} placeholder={`机场${index + 1}`} onChange={(event) => updateSubscription(index, { name: event.target.value })} />
                        {details[`subscriptions.${index}.name`]?.[0] && <small className="field-warning" role="alert">{details[`subscriptions.${index}.name`][0]}</small>}
                      </div>
                      <div>
                        <label>订阅地址</label>
                        <input aria-invalid={Boolean(details[`subscriptions.${index}.url`])} type="url" value={subscription.url} placeholder="https://example.com/subscribe?..." onChange={(event) => updateSubscription(index, { url: event.target.value })} />
                        {details[`subscriptions.${index}.url`]?.[0] && <small className="field-warning" role="alert">{details[`subscriptions.${index}.url`][0]}</small>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {details.subscriptions?.[0] && <small className="field-warning" role="alert">{details.subscriptions[0]}</small>}
              <button className="button button-secondary" type="button" disabled={form.subscriptions.length >= 10} onClick={() => setForm({ ...form, subscriptions: [...form.subscriptions, { name: `机场${form.subscriptions.length + 1}`, url: '' }] })}>
                <Plus size={16} /> 添加订阅
              </button>
            </FormSection>

            <FormSection number="5" title="配置短码" description="随机生成 6 位且自动避开已用短码；手动填写支持 5～32 位。" icon={<Route size={18} />}>
              <label>配置链接<span className="required">*</span></label>
              <div className="path-input">
                <span>{window.location.origin}/m/</span>
                <input aria-invalid={Boolean(slugWarning || details.slug)} aria-describedby={slugWarning || details.slug ? 'slug-warning' : undefined} value={form.slug} minLength={5} maxLength={32} pattern="[a-z0-9]{5,32}" onChange={(event) => setForm({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9]/gu, '').slice(0, 32) })} />
                <button className="icon-button" disabled={randomizing} type="button" title="生成未使用的随机短码" onClick={() => void replaceWithRandomSlug()}><RefreshCw className={randomizing ? 'spin' : undefined} size={17} /></button>
              </div>
              {(slugWarning || details.slug?.[0]) && <small id="slug-warning" className="field-warning" role="alert">{slugWarning || details.slug?.[0]}</small>}
            </FormSection>

            <FormSection number="6" title="Token 访问保护" description="默认开启；只有携带正确 Token 的地址才能获取 YAML。" icon={<KeyRound size={18} />}>
              <label className="switch-row">
                <span><strong>启用 Token 保护</strong><small>推荐保持开启；修改 Token 后旧地址立即失效</small></span>
                <input type="checkbox" checked={form.tokenEnabled} onChange={(event) => {
                  const enabled = event.target.checked
                  setForm((current) => ({ ...current, tokenEnabled: enabled, token: enabled && !current.token ? randomToken() : current.token }))
                }} />
              </label>
              {!form.tokenEnabled && <div className="security-notice" role="note">关闭 Token 后，任何获得或猜到短码的人都可以直接下载此配置。</div>}
              <div className="token-input">
                <input disabled={!form.tokenEnabled} aria-invalid={Boolean(details.token)} value={form.token} minLength={10} placeholder="至少 10 个字符" onChange={(event) => setForm({ ...form, token: event.target.value })} />
                <button className="button button-secondary" disabled={!form.tokenEnabled} type="button" onClick={() => setForm({ ...form, token: randomToken() })}><RefreshCw size={15} /> 随机</button>
              </div>
              {details.token?.[0] && <small className="field-warning" role="alert">{details.token[0]}</small>}
              {form.tokenEnabled && <small className="security-tip">为了安全，建议使用更长并增加字母、数字和符号的复杂度；具体内容由你决定。</small>}
            </FormSection>

            <FormSection number="7" title="到期时间" description="到期后停止返回 YAML，后台数据和统计仍然保留。" icon={<CalendarClock size={18} />}>
              <div className="radio-grid">
                <label className={`radio-card ${form.expirationMode === 'never' ? 'selected' : ''}`}>
                  <input type="radio" name="expiration" checked={form.expirationMode === 'never'} onChange={() => setForm({ ...form, expirationMode: 'never' })} />
                  <span><strong>永不过期</strong><small>适合长期使用的设备</small></span>
                </label>
                <label className={`radio-card ${form.expirationMode === 'days' ? 'selected' : ''}`}>
                  <input type="radio" name="expiration" checked={form.expirationMode === 'days'} onChange={() => setForm({ ...form, expirationMode: 'days' })} />
                  <span><strong>指定有效天数</strong><small>从本次保存时间开始计算</small></span>
                </label>
              </div>
              <div className="days-input">
                <input aria-invalid={Boolean(details.expirationDays)} type="number" min={1} max={3650} disabled={form.expirationMode !== 'days'} value={form.expirationDays ?? 30} onChange={(event) => setForm({ ...form, expirationDays: Number(event.target.value) })} />
                <span>天</span>
              </div>
              {details.expirationDays?.[0] && <small className="field-warning" role="alert">{details.expirationDays[0]}</small>}
            </FormSection>

            <FormSection number="8" title="个人规则" description="按顺序插入 rules 顶部；IP 规则自动附加 no-resolve。" icon={<Route size={18} />}>
              <div className="repeat-list">
                {form.customRules.map((rule, index) => (
                  <div className="rule-row" key={index}>
                    <select aria-label="匹配方式" value={rule.type} onChange={(event) => updateRule(index, { type: event.target.value as CustomRuleInput['type'] })}>
                      {RULE_TYPES.map((type) => <option key={type}>{type}</option>)}
                    </select>
                    <input aria-label="规则内容" value={rule.value} placeholder={rule.type.startsWith('IP-') ? '192.0.2.0/24' : 'example.com'} onChange={(event) => updateRule(index, { value: event.target.value })} />
                    <select aria-label="分流策略" value={rule.policy} onChange={(event) => updateRule(index, { policy: event.target.value })}>
                      {(template?.policies ?? ['直连']).map((policy) => <option key={policy}>{policy}</option>)}
                    </select>
                    <button className="icon-button danger" type="button" aria-label="删除规则" onClick={() => setForm({ ...form, customRules: form.customRules.filter((_, position) => position !== index) })}><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
              <button className="button button-secondary" type="button" disabled={form.customRules.length >= 100} onClick={() => setForm({ ...form, customRules: [...form.customRules, { type: 'DOMAIN-SUFFIX', value: '', policy: defaultPolicy }] })}>
                <Plus size={16} /> 添加个人规则
              </button>
            </FormSection>
          </div>

          <footer className="dialog-footer">
            {error && (
              <div className="dialog-footer-error" role="alert">
                <strong>{error}</strong>
                {detailMessages.length > 0 && <span>{detailMessages[0]}{detailMessages.length > 1 ? `，另有 ${detailMessages.length - 1} 项错误` : ''}</span>}
              </div>
            )}
            <div className="dialog-footer-actions">
              <button className="button button-secondary" type="button" onClick={onClose}>取消</button>
              <button className="button button-primary" type="submit" disabled={saving}>
                {saving && <LoaderCircle className="spin" size={16} />}{profile ? '保存并重新生成' : '创建配置链接'}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  )
}

function FormSection({ number, title, description, icon, children }: { number: string; title: string; description: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="form-section">
      <header>
        <span className="section-number">{number}</span>
        <span className="section-icon">{icon}</span>
        <div><h3>{title}</h3><p>{description}</p></div>
      </header>
      <div className="section-fields">{children}</div>
    </section>
  )
}
