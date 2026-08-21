import {
  CalendarClock,
  AlertTriangle,
  ChevronDown,
  FileText,
  GripVertical,
  KeyRound,
  LayoutTemplate,
  Link2,
  LoaderCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Route,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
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

interface RuleDragSession {
  pointerId: number
  fromIndex: number
  targetIndex: number
  startY: number
  startScrollTop: number
  centers: number[]
  row: HTMLElement
  handle: HTMLButtonElement
  scrollContainer: HTMLElement | null
}

let nextRuleKey = 0
const createRuleKey = (): string => `rule-${++nextRuleKey}`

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
    subscriptions: [{ name: '机场1', url: '', updateProxy: '直连' }],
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
  const [ruleKeys, setRuleKeys] = useState<string[]>(() => (profile?.customRules ?? []).map(createRuleKey))
  const [error, setError] = useState('')
  const [details, setDetails] = useState<Record<string, string[]>>({})
  const [saving, setSaving] = useState(false)
  const [randomizing, setRandomizing] = useState(false)
  const [closing, setClosing] = useState(false)
  const [draggingRuleIndex, setDraggingRuleIndex] = useState<number | null>(null)
  const [ruleDropIndex, setRuleDropIndex] = useState<number | null>(null)
  const [ruleOrderMessage, setRuleOrderMessage] = useState('')
  const closeTimer = useRef<number | null>(null)
  const ruleListRef = useRef<HTMLDivElement | null>(null)
  const ruleDragRef = useRef<RuleDragSession | null>(null)
  const pendingRuleRects = useRef<Map<string, DOMRect> | null>(null)

  const requestClose = useCallback((complete: () => void = onClose) => {
    if (closeTimer.current !== null) return
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      complete()
    }, 160)
  }, [onClose])

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [requestClose])

  useEffect(() => {
    const nextForm = profile ? inputFromProfile(profile) : blankInput(templates)
    setForm(nextForm)
    setRuleKeys(nextForm.customRules.map(createRuleKey))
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

  useLayoutEffect(() => {
    const previousRects = pendingRuleRects.current
    if (!previousRects || !ruleListRef.current) return
    pendingRuleRects.current = null
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    ruleListRef.current.querySelectorAll<HTMLElement>('.rule-row').forEach((row) => {
      const key = row.dataset.ruleKey
      const previous = key ? previousRects.get(key) : undefined
      if (!previous) return
      const current = row.getBoundingClientRect()
      const deltaX = previous.left - current.left
      const deltaY = previous.top - current.top
      if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) return
      row.animate(
        [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 200, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' },
      )
    })
  }, [ruleKeys])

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
  const subscriptionUpdateGroups = (template?.policies ?? []).filter((policy) => policy !== '直连' && policy !== 'REJECT')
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

  function captureRuleRects(): Map<string, DOMRect> {
    const entries = Array.from(ruleListRef.current?.querySelectorAll<HTMLElement>('.rule-row') ?? [])
      .flatMap((row): Array<[string, DOMRect]> => row.dataset.ruleKey ? [[row.dataset.ruleKey, row.getBoundingClientRect()]] : [])
    return new Map(entries)
  }

  function reorderRule(fromIndex: number, toIndex: number, previousRects = captureRuleRects()) {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= form.customRules.length) return
    pendingRuleRects.current = previousRects
    setForm((current) => {
      const customRules = [...current.customRules]
      const [movedRule] = customRules.splice(fromIndex, 1)
      if (!movedRule) return current
      customRules.splice(toIndex, 0, movedRule)
      return { ...current, customRules }
    })
    setRuleKeys((current) => {
      const keys = [...current]
      const [movedKey] = keys.splice(fromIndex, 1)
      if (!movedKey) return current
      keys.splice(toIndex, 0, movedKey)
      return keys
    })
    setRuleOrderMessage(`已将第 ${fromIndex + 1} 条规则移动到第 ${toIndex + 1} 条`)
  }

  function addRule() {
    setForm((current) => ({ ...current, customRules: [...current.customRules, { type: 'DOMAIN-SUFFIX', value: '', policy: defaultPolicy }] }))
    setRuleKeys((current) => [...current, createRuleKey()])
  }

  function deleteRule(index: number) {
    setForm((current) => ({ ...current, customRules: current.customRules.filter((_, position) => position !== index) }))
    setRuleKeys((current) => current.filter((_, position) => position !== index))
  }

  function startRuleDrag(event: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const row = event.currentTarget.closest<HTMLElement>('.rule-row')
    if (!row || !ruleListRef.current || ruleDragRef.current) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    const scrollContainer = row.closest<HTMLElement>('.dialog-body')
    ruleDragRef.current = {
      pointerId: event.pointerId,
      fromIndex: index,
      targetIndex: index,
      startY: event.clientY,
      startScrollTop: scrollContainer?.scrollTop ?? 0,
      centers: Array.from(ruleListRef.current.querySelectorAll<HTMLElement>('.rule-row')).map((candidate) => {
        const rect = candidate.getBoundingClientRect()
        return rect.top + rect.height / 2
      }),
      row,
      handle: event.currentTarget,
      scrollContainer,
    }
    setDraggingRuleIndex(index)
    setRuleDropIndex(index)
  }

  function moveRuleDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = ruleDragRef.current
    if (!session || session.pointerId !== event.pointerId) return
    event.preventDefault()
    const scrollDelta = (session.scrollContainer?.scrollTop ?? 0) - session.startScrollTop
    session.row.style.transform = `translateY(${event.clientY - session.startY + scrollDelta}px)`

    const viewport = session.scrollContainer?.getBoundingClientRect()
    if (viewport && session.scrollContainer) {
      if (event.clientY < viewport.top + 48) session.scrollContainer.scrollBy({ top: -10 })
      else if (event.clientY > viewport.bottom - 48) session.scrollContainer.scrollBy({ top: 10 })
    }

    let closestIndex = session.fromIndex
    let closestDistance = Number.POSITIVE_INFINITY
    const updatedScrollDelta = (session.scrollContainer?.scrollTop ?? 0) - session.startScrollTop
    session.centers.forEach((center, index) => {
      const distance = Math.abs(event.clientY - (center - updatedScrollDelta))
      if (distance < closestDistance) {
        closestDistance = distance
        closestIndex = index
      }
    })
    if (closestIndex !== session.targetIndex) {
      session.targetIndex = closestIndex
      setRuleDropIndex(closestIndex)
    }
  }

  function finishRuleDrag(event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) {
    const session = ruleDragRef.current
    if (!session || session.pointerId !== event.pointerId) return
    const previousRects = captureRuleRects()
    session.row.style.transform = ''
    ruleDragRef.current = null
    if (session.handle.hasPointerCapture(event.pointerId)) session.handle.releasePointerCapture(event.pointerId)
    setDraggingRuleIndex(null)
    setRuleDropIndex(null)
    if (!cancelled) reorderRule(session.fromIndex, session.targetIndex, previousRects)
  }

  function handleRuleOrderKey(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    const nextIndex = event.key === 'ArrowUp' ? index - 1 : index + 1
    reorderRule(index, nextIndex)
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
      requestClose(onSaved)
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
    <div className={`modal-backdrop ${closing ? 'is-closing' : ''}`} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && requestClose()}>
      <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title" aria-busy={saving}>
        <header className="dialog-header">
          <div>
            <p className="eyebrow">CONFIGURATION PROFILE</p>
            <h2 id="profile-dialog-title">{profile ? '编辑配置链接' : '创建配置链接'}</h2>
            <p className="muted">填写订阅信息，生成可直接导入 Mihomo 的 YAML 地址。</p>
          </div>
          <button className="icon-button" type="button" aria-label="关闭" onClick={() => requestClose()}><X size={19} /></button>
        </header>

        <form onSubmit={submit}>
          <div className="dialog-body">
            <FormSection title="配置文件名" description="用于后台显示和 YAML 响应文件名" icon={<FileText size={17} />} htmlFor="config-name" required>
              <div className="suffix-input">
                <input id="config-name" aria-invalid={Boolean(details.configName)} value={form.configName} maxLength={80} placeholder="例如：home" onChange={(event) => setForm({ ...form, configName: event.target.value })} />
                <span>.yaml</span>
              </div>
              {details.configName?.[0] && <small className="field-warning" role="alert">{details.configName[0]}</small>}
            </FormSection>

            <FormSection title="备注" description="仅供后台查找和区分，不会写入配置" icon={<MessageSquareText size={17} />} htmlFor="profile-remark">
              <textarea id="profile-remark" rows={2} maxLength={200} value={form.remark} placeholder="例如：家里 OpenWrt 使用" onChange={(event) => setForm({ ...form, remark: event.target.value })} />
              <small className="field-counter">{form.remark.length}/200</small>
            </FormSection>

            <FormSection title="配置模板" description="已生成的配置不会跟随仓库模板自动变化" icon={<LayoutTemplate size={17} />} htmlFor="profile-template" required>
              <select id="profile-template" aria-invalid={Boolean(details.templateId)} value={form.templateId} onChange={(event) => setForm({ ...form, templateId: event.target.value })}>
                {templates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id} disabled={!candidate.compatible}>
                    {candidate.name}{candidate.compatible ? '' : '（缺少生成标记）'}
                  </option>
                ))}
              </select>
              {details.templateId?.[0] && <small className="field-warning" role="alert">{details.templateId[0]}</small>}
            </FormSection>

            <FormSection title="配置短码" description="随机生成 6 位；手动填写支持 5～32 位" icon={<Route size={17} />} htmlFor="profile-slug" required>
              <div className="path-input">
                <span>{window.location.origin}/m/</span>
                <input id="profile-slug" aria-invalid={Boolean(slugWarning || details.slug)} aria-describedby={slugWarning || details.slug ? 'slug-warning' : undefined} value={form.slug} minLength={5} maxLength={32} pattern="[a-z0-9]{5,32}" onChange={(event) => setForm({ ...form, slug: event.target.value.toLowerCase().replace(/[^a-z0-9]/gu, '').slice(0, 32) })} />
                <button className="icon-button" disabled={randomizing} type="button" aria-label="生成未使用的随机短码" title="生成未使用的随机短码" onClick={() => void replaceWithRandomSlug()}><RefreshCw className={randomizing ? 'spin' : undefined} size={17} /></button>
              </div>
              {(slugWarning || details.slug?.[0]) && <small id="slug-warning" className="field-warning" role="alert">{slugWarning || details.slug?.[0]}</small>}
            </FormSection>

            <FormSection title="机场订阅" description="最多添加 10 个机场；更新默认直连" icon={<Link2 size={17} />}>
              <div className="subscription-table">
                <div className="subscription-table-head" aria-hidden="true">
                  <span />
                  <span>机场名称</span>
                  <span>订阅地址</span>
                  <span>更新方式</span>
                  <span />
                </div>
                <div className="subscription-rows">
                  {form.subscriptions.map((subscription, index) => (
                    <div className="subscription-row" key={index}>
                      <span className="subscription-index" aria-label={`订阅 ${index + 1}`}>{index + 1}</span>
                      <div className="subscription-cell subscription-name">
                        <input aria-label={`订阅 ${index + 1} 的机场名称`} aria-invalid={Boolean(details[`subscriptions.${index}.name`])} value={subscription.name} maxLength={40} placeholder={`机场${index + 1}`} onChange={(event) => updateSubscription(index, { name: event.target.value })} />
                        {details[`subscriptions.${index}.name`]?.[0] && <small className="field-warning" role="alert">{details[`subscriptions.${index}.name`][0]}</small>}
                      </div>
                      <div className="subscription-cell subscription-url">
                        <input aria-label={`订阅 ${index + 1} 的订阅地址`} aria-invalid={Boolean(details[`subscriptions.${index}.url`])} type="url" value={subscription.url} placeholder="https://example.com/subscribe?..." onChange={(event) => updateSubscription(index, { url: event.target.value })} />
                        {details[`subscriptions.${index}.url`]?.[0] && <small className="field-warning" role="alert">{details[`subscriptions.${index}.url`][0]}</small>}
                      </div>
                      <div className="subscription-cell subscription-update-proxy">
                        <select aria-label={`订阅 ${index + 1} 的更新方式`} aria-invalid={Boolean(details[`subscriptions.${index}.updateProxy`])} value={subscription.updateProxy} onChange={(event) => updateSubscription(index, { updateProxy: event.target.value })}>
                          <option value="直连">直连更新（默认）</option>
                          {subscription.updateProxy !== '直连' && !subscriptionUpdateGroups.includes(subscription.updateProxy) && (
                            <option value={subscription.updateProxy}>当前模板不可用 · {subscription.updateProxy}</option>
                          )}
                          {subscriptionUpdateGroups.length > 0 && (
                            <optgroup label="通过分流组更新">
                              {subscriptionUpdateGroups.map((policy) => <option key={policy} value={policy}>{policy}</option>)}
                            </optgroup>
                          )}
                        </select>
                        {details[`subscriptions.${index}.updateProxy`]?.[0] && <small className="field-warning" role="alert">{details[`subscriptions.${index}.updateProxy`][0]}</small>}
                      </div>
                      {form.subscriptions.length > 1 ? (
                        <button className="icon-button danger subscription-delete" type="button" aria-label={`删除订阅 ${index + 1}`} title={`删除订阅 ${index + 1}`} onClick={() => setForm({ ...form, subscriptions: form.subscriptions.filter((_, position) => position !== index) })}>
                          <Trash2 size={16} />
                        </button>
                      ) : <span className="subscription-delete-spacer" aria-hidden="true" />}
                    </div>
                  ))}
                </div>
              </div>
              {details.subscriptions?.[0] && <small className="field-warning" role="alert">{details.subscriptions[0]}</small>}
              <button className="button button-secondary" type="button" disabled={form.subscriptions.length >= 10} onClick={() => setForm({ ...form, subscriptions: [...form.subscriptions, { name: `机场${form.subscriptions.length + 1}`, url: '', updateProxy: '直连' }] })}>
                <Plus size={16} /> 添加订阅
              </button>
            </FormSection>

            <DisclosureSection
              title="访问保护与到期时间"
              description={`${form.tokenEnabled ? 'Token 已开启' : '公开访问'} · ${form.expirationMode === 'never' ? '永不过期' : `${form.expirationDays ?? 30} 天后到期`}`}
              icon={<KeyRound size={17} />}
              forceOpen={Boolean(details.token || details.expirationDays)}
            >
              <label className="switch-row">
                <span><strong>启用 Token 保护</strong><small>只有携带正确 Token 的地址才能获取 YAML</small></span>
                <span className="switch-control">
                  <input type="checkbox" checked={form.tokenEnabled} onChange={(event) => {
                    const enabled = event.target.checked
                    setForm((current) => ({ ...current, tokenEnabled: enabled, token: enabled && !current.token ? randomToken() : current.token }))
                  }} />
                  <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
                </span>
              </label>
              {!form.tokenEnabled && <div className="security-notice motion-message" role="note"><AlertTriangle size={16} /><span>关闭后，任何获得或猜到短码的人都能下载此配置。</span></div>}
              <div className="token-input">
                <input disabled={!form.tokenEnabled} aria-label="访问 Token" aria-invalid={Boolean(details.token)} value={form.token} minLength={10} placeholder="至少 10 个字符" onChange={(event) => setForm({ ...form, token: event.target.value })} />
                <button className="icon-button" disabled={!form.tokenEnabled} type="button" aria-label="随机生成 Token" title="随机生成 Token" onClick={() => setForm({ ...form, token: randomToken() })}><RefreshCw size={16} /></button>
              </div>
              {details.token?.[0] && <small className="field-warning" role="alert">{details.token[0]}</small>}
              {form.tokenEnabled && <small className="security-tip motion-message">至少 10 位；建议混合字母、数字和符号，复杂度由你决定。</small>}

              <div className="disclosure-divider" />

              <div className="compact-field-heading">
                <label htmlFor="expiration-mode"><CalendarClock size={15} />到期时间</label>
                <small>到期后停止返回 YAML，后台数据和统计仍保留</small>
              </div>
              <div className="expiry-row">
                <select id="expiration-mode" value={form.expirationMode} onChange={(event) => setForm({ ...form, expirationMode: event.target.value as ProfileInput['expirationMode'] })}>
                  <option value="never">永不过期</option>
                  <option value="days">指定有效天数</option>
                </select>
                {form.expirationMode === 'days' && (
                  <div className="days-input motion-message">
                    <input aria-label="有效天数" aria-invalid={Boolean(details.expirationDays)} type="number" min={1} max={3650} value={form.expirationDays ?? 30} onChange={(event) => setForm({ ...form, expirationDays: Number(event.target.value) })} />
                    <span>天</span>
                  </div>
                )}
              </div>
              <small className="field-help">{form.expirationMode === 'never' ? '适合长期使用的设备' : '从本次保存时间开始计算'}</small>
              {details.expirationDays?.[0] && <small className="field-warning" role="alert">{details.expirationDays[0]}</small>}
            </DisclosureSection>

            <DisclosureSection
              title="个人规则"
              description={`${form.customRules.length} 条规则 · 按顺序插入 rules 顶部`}
              icon={<Route size={17} />}
              forceOpen={Object.keys(details).some((key) => key.startsWith('customRules'))}
            >
              <div className="repeat-list rule-list" ref={ruleListRef}>
                {form.customRules.map((rule, index) => {
                  const isDragging = draggingRuleIndex === index
                  const isDropTarget = draggingRuleIndex !== null && ruleDropIndex === index && !isDragging
                  const dropDirection = isDropTarget && ruleDropIndex !== null && ruleDropIndex < draggingRuleIndex ? 'is-drop-before' : isDropTarget ? 'is-drop-after' : ''
                  return (
                    <div className={`rule-row ${isDragging ? 'is-dragging' : ''} ${dropDirection}`} data-rule-key={ruleKeys[index]} key={ruleKeys[index] ?? index}>
                      <button
                        className="rule-drag-handle"
                        type="button"
                        aria-label={`调整第 ${index + 1} 条规则顺序；按住拖动，或按 Alt 加上下方向键`}
                        title="拖动调整顺序"
                        onKeyDown={(event) => handleRuleOrderKey(event, index)}
                        onPointerDown={(event) => startRuleDrag(event, index)}
                        onPointerMove={moveRuleDrag}
                        onPointerUp={finishRuleDrag}
                        onPointerCancel={(event) => finishRuleDrag(event, true)}
                        onLostPointerCapture={(event) => finishRuleDrag(event, true)}
                      >
                        <GripVertical size={17} />
                      </button>
                      <select aria-label="匹配方式" value={rule.type} onChange={(event) => updateRule(index, { type: event.target.value as CustomRuleInput['type'] })}>
                        {RULE_TYPES.map((type) => <option key={type}>{type}</option>)}
                      </select>
                      <input aria-label="规则内容" value={rule.value} placeholder={rule.type.startsWith('IP-') ? '192.0.2.0/24' : 'example.com'} onChange={(event) => updateRule(index, { value: event.target.value })} />
                      <select aria-label="分流策略" value={rule.policy} onChange={(event) => updateRule(index, { policy: event.target.value })}>
                        {(template?.policies ?? ['直连']).map((policy) => <option key={policy}>{policy}</option>)}
                      </select>
                      <button className="icon-button danger" type="button" aria-label={`删除第 ${index + 1} 条规则`} onClick={() => deleteRule(index)}><Trash2 size={16} /></button>
                    </div>
                  )
                })}
              </div>
              <span className="sr-only" aria-live="polite">{ruleOrderMessage}</span>
              <button className="button button-secondary" type="button" disabled={form.customRules.length >= 100} onClick={addRule}>
                <Plus size={16} /> 添加个人规则
              </button>
              <small className="field-help">拖动左侧手柄可调整匹配优先级；IP 规则会自动附加 no-resolve。</small>
            </DisclosureSection>
          </div>

          <footer className="dialog-footer">
            {error && (
              <div className="dialog-footer-error motion-message" role="alert">
                <AlertTriangle size={16} />
                <span><strong>{error}</strong>{detailMessages.length > 0 && <small>{detailMessages[0]}{detailMessages.length > 1 ? `，另有 ${detailMessages.length - 1} 项错误` : ''}</small>}</span>
              </div>
            )}
            <div className="dialog-footer-actions">
              <button className="button button-secondary" type="button" onClick={() => requestClose()}>取消</button>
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

function FormSection({ title, description, icon, htmlFor, required = false, children }: { title: string; description: string; icon: ReactNode; htmlFor?: string; required?: boolean; children: ReactNode }) {
  return (
    <section className="form-section">
      <header>
        <span className="section-icon">{icon}</span>
        <div>
          {htmlFor
            ? <label className="section-title" htmlFor={htmlFor}>{title}{required && <span className="required">*</span>}</label>
            : <h3 className="section-title">{title}</h3>}
          <p>{description}</p>
        </div>
      </header>
      <div className="section-fields">{children}</div>
    </section>
  )
}

function DisclosureSection({ title, description, icon, forceOpen = false, children }: { title: string; description: string; icon: ReactNode; forceOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (forceOpen) setOpen(true)
  }, [forceOpen])

  return (
    <section className="form-disclosure" data-open={open}>
      <button className="disclosure-trigger" type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span className="disclosure-icon">{icon}</span>
        <span><strong>{title}</strong><small>{description}</small></span>
        <ChevronDown className="disclosure-chevron" size={17} />
      </button>
      <div className="disclosure-content" aria-hidden={!open} inert={!open}>
        <div className="disclosure-content-clip">
          <div className="disclosure-fields">{children}</div>
        </div>
      </div>
    </section>
  )
}
