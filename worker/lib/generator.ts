import { parseDocument } from 'yaml'
import type { CustomRuleInput, SubscriptionInput } from '../../shared/contracts'
import type { TemplateDefinition } from './templates'

interface GenerateOptions {
  template: TemplateDefinition
  subscriptions: SubscriptionInput[]
  customRules: CustomRuleInput[]
}

const quote = (value: string): string => JSON.stringify(value)

function replaceMarkedBlock(source: string, marker: string, body: string): string {
  const startMarker = `# @mihomo-hub:${marker}:start`
  const endMarker = `# @mihomo-hub:${marker}:end`
  const start = source.indexOf(startMarker)
  const end = source.indexOf(endMarker)
  if (start < 0 || end < 0 || end <= start) throw new Error(`模板缺少 ${marker} 生成标记`)

  const insertAt = start + startMarker.length
  return `${source.slice(0, insertAt)}\n${body}${source.slice(end)}`
}

function renderProviders(subscriptions: SubscriptionInput[]): string {
  return subscriptions
    .map((subscription, index) => {
      const fileNumber = String(index + 1).padStart(2, '0')
      const updateProxy = subscription.updateProxy === '直连' ? '直连' : quote(subscription.updateProxy)
      return [
        `  ${quote(subscription.name)}:`,
        `    url: ${quote(subscription.url)}`,
        '    type: http',
        `    path: ./proxy_providers/provider_${fileNumber}.yaml`,
        '    interval: 86400',
        `    proxy: ${updateProxy}`,
        '    health-check:',
        '      enable: true',
        '      url: https://www.gstatic.com/generate_204',
        '      interval: 300',
        '    override:',
        `      additional-prefix: ${quote(`[${subscription.name}] `)}`,
        '      udp: true',
        '    exclude-filter: "(?i)(过期|剩余流量)"',
        '',
      ].join('\n')
    })
    .join('\n')
}

function renderProviderGroups(subscriptions: SubscriptionInput[]): string {
  const groupNames = subscriptions.map((subscription) => `🏢 ${subscription.name}`)
  const airportGroups = subscriptions.map((subscription) => {
    const groupName = `🏢 ${subscription.name}`
    return `  - {name: ${quote(groupName)}, type: url-test, use: [${quote(subscription.name)}], url: "https://www.gstatic.com/generate_204", interval: 300, tolerance: 20, lazy: true, hidden: true}`
  })
  const switchMembers = [...groupNames, '♻️ 自动选择', '🌐 全部节点', '直连']
    .map(quote)
    .join(', ')

  return [
    '  # 各机场自动选择最快节点',
    ...airportGroups,
    '',
    '  # 机场层级切换',
    `  - {name: "🏢 机场切换", type: select, proxies: [${switchMembers}]}`,
    '',
  ].join('\n')
}

function renderCustomRules(rules: CustomRuleInput[]): string {
  if (rules.length === 0) return '  # 暂无个人规则。\n  '
  return `${rules
    .map((rule) => {
      const suffix = rule.type === 'IP-CIDR' || rule.type === 'IP-CIDR6' ? ',no-resolve' : ''
      return `  - ${quote(`${rule.type},${rule.value},${rule.policy}${suffix}`)}`
    })
    .join('\n')}\n  `
}

function validateGeneratedYaml(
  yaml: string,
  subscriptions: SubscriptionInput[],
  customRules: CustomRuleInput[],
): void {
  const document = parseDocument(yaml)
  if (document.errors.length > 0) {
    throw new Error(`生成的 YAML 无效：${document.errors[0]?.message ?? '未知错误'}`)
  }

  const data = document.toJS() as {
    'proxy-providers'?: Record<string, { proxy?: string }>
    'proxy-groups'?: Array<{ name?: string; use?: string[] }>
    rules?: string[]
  }
  const providers = data['proxy-providers'] ?? {}
  if (Object.keys(providers).length !== subscriptions.length) throw new Error('生成的机场数量不正确')

  const groups = data['proxy-groups'] ?? []
  for (const subscription of subscriptions) {
    const provider = providers[subscription.name]
    if (!provider) throw new Error(`机场 ${subscription.name} 未写入 proxy-providers`)
    if (provider.proxy !== subscription.updateProxy) throw new Error(`机场 ${subscription.name} 的订阅更新方式生成失败`)
    const group = groups.find((candidate) => candidate.name === `🏢 ${subscription.name}`)
    if (!group?.use?.includes(subscription.name)) throw new Error(`机场 ${subscription.name} 的策略组引用不正确`)
  }

  const generatedRules = data.rules ?? []
  for (const [index, rule] of customRules.entries()) {
    const suffix = rule.type === 'IP-CIDR' || rule.type === 'IP-CIDR6' ? ',no-resolve' : ''
    if (generatedRules[index] !== `${rule.type},${rule.value},${rule.policy}${suffix}`) {
      throw new Error(`第 ${index + 1} 条个人规则生成失败`)
    }
  }
}

export function generateConfig({ template, subscriptions, customRules }: GenerateOptions): string {
  const allowedPolicies = new Set([
    ...template.policies,
    ...subscriptions.map((subscription) => `🏢 ${subscription.name}`),
  ])
  const allowedUpdateProxies = new Set(template.policies.filter((policy) => policy !== 'REJECT'))
  for (const subscription of subscriptions) {
    if (!allowedUpdateProxies.has(subscription.updateProxy)) {
      throw new Error(`模板中不存在订阅更新分流组：${subscription.updateProxy}`)
    }
  }
  for (const rule of customRules) {
    if (!allowedPolicies.has(rule.policy)) throw new Error(`模板中不存在分流策略：${rule.policy}`)
  }
  if (subscriptions.some((subscription) => subscription.name === '机场切换')) {
    throw new Error('机场名称不能使用保留名称“机场切换”')
  }

  let output = template.source
  output = replaceMarkedBlock(output, 'providers', renderProviders(subscriptions))
  output = replaceMarkedBlock(output, 'provider-groups', renderProviderGroups(subscriptions))
  output = replaceMarkedBlock(output, 'custom-rules', renderCustomRules(customRules))
  validateGeneratedYaml(output, subscriptions, customRules)
  return output
}
