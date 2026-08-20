import { z } from 'zod'
import { RULE_TYPES } from '../../shared/contracts'
import { isReservedPath } from '../../shared/reserved-paths'

const configNamePattern = /^[\p{L}\p{N}_\- ]+$/u
const slugPattern = /^[a-z0-9]{6}$/u

function isIpv4Cidr(value: string): boolean {
  const [address, prefix, extra] = value.split('/')
  if (extra !== undefined || !prefix || !/^\d{1,2}$/u.test(prefix)) return false
  const prefixNumber = Number(prefix)
  const octets = address?.split('.') ?? []
  return prefixNumber >= 0 && prefixNumber <= 32 && octets.length === 4 && octets.every((octet) => {
    if (!/^\d{1,3}$/u.test(octet)) return false
    const number = Number(octet)
    return number >= 0 && number <= 255
  })
}

function isIpv6Cidr(value: string): boolean {
  const separator = value.lastIndexOf('/')
  if (separator <= 0) return false
  const address = value.slice(0, separator)
  const prefix = value.slice(separator + 1)
  if (!/^\d{1,3}$/u.test(prefix) || Number(prefix) > 128) return false
  try {
    new URL(`http://[${address}]/`)
    return address.includes(':')
  } catch {
    return false
  }
}

const subscriptionSchema = z.object({
  name: z.string().trim().min(1, '请输入机场名称').max(40, '机场名称不能超过 40 个字符'),
  url: z
    .string()
    .trim()
    .max(4096, '订阅地址不能超过 4096 个字符')
    .url('请输入有效的订阅地址')
    .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), '订阅地址必须使用 HTTP 或 HTTPS'),
})

const customRuleSchema = z
  .object({
    type: z.enum(RULE_TYPES),
    value: z.string().trim().min(1, '请输入规则内容').max(253, '规则内容过长'),
    policy: z.string().trim().min(1, '请选择分流策略').max(80),
  })
  .superRefine((rule, context) => {
    if (/[\r\n,]/u.test(rule.value)) {
      context.addIssue({ code: 'custom', path: ['value'], message: '规则内容不能包含逗号或换行' })
      return
    }
    if (rule.type.startsWith('DOMAIN') && (/^https?:\/\//iu.test(rule.value) || /\//u.test(rule.value))) {
      context.addIssue({ code: 'custom', path: ['value'], message: '域名规则只填写域名，不要包含协议或路径' })
    }
    if (rule.type === 'IP-CIDR' && !isIpv4Cidr(rule.value)) {
      context.addIssue({ code: 'custom', path: ['value'], message: '请输入 IPv4 CIDR，例如 192.0.2.0/24' })
    }
    if (rule.type === 'IP-CIDR6' && !isIpv6Cidr(rule.value)) {
      context.addIssue({ code: 'custom', path: ['value'], message: '请输入 IPv6 CIDR，例如 2001:db8::/32' })
    }
  })

export const profileInputSchema = z
  .object({
    configName: z
      .string()
      .trim()
      .min(1, '请输入配置文件名')
      .max(80, '配置文件名不能超过 80 个字符')
      .transform((value) => value.replace(/\.ya?ml$/iu, '').trim())
      .refine((value) => configNamePattern.test(value), '文件名只能包含中文、英文、数字、空格、短横线和下划线'),
    remark: z.string().trim().max(200, '备注不能超过 200 个字符').default(''),
    templateId: z.string().trim().min(1, '请选择配置模板'),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(slugPattern, '短码必须是 6 位小写英文或数字')
      .refine((value) => !isReservedPath(value), '该短码属于系统保留路径或高风险弱短码，请更换'),
    tokenEnabled: z.boolean(),
    token: z.string().trim().max(128, 'Token 不能超过 128 个字符').default(''),
    expirationMode: z.enum(['never', 'days']),
    expirationDays: z.number().int().min(1).max(3650).optional(),
    subscriptions: z.array(subscriptionSchema).min(1, '至少添加一个订阅').max(10, '最多添加 10 个订阅'),
    customRules: z.array(customRuleSchema).max(100, '个人规则最多 100 条').default([]),
  })
  .superRefine((input, context) => {
    if (input.tokenEnabled && input.token.length < 6) {
      context.addIssue({ code: 'custom', path: ['token'], message: '启用保护后 Token 至少需要 6 个字符' })
    }
    if (input.expirationMode === 'days' && input.expirationDays === undefined) {
      context.addIssue({ code: 'custom', path: ['expirationDays'], message: '请输入有效天数' })
    }
    const names = input.subscriptions.map((subscription) => subscription.name.toLocaleLowerCase())
    if (new Set(names).size !== names.length) {
      context.addIssue({ code: 'custom', path: ['subscriptions'], message: '机场名称不能重复' })
    }
    if (input.subscriptions.some((subscription) => subscription.name === '机场切换')) {
      context.addIssue({ code: 'custom', path: ['subscriptions'], message: '机场名称不能使用保留名称“机场切换”' })
    }
  })

export const settingsSchema = z.object({
  decoyUrl: z
    .string()
    .trim()
    .url('请输入有效的伪装地址')
    .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), '伪装地址必须使用 HTTP 或 HTTPS'),
  siteTitle: z.string().trim().min(1, '请输入站点名称').max(50, '站点名称不能超过 50 个字符'),
  githubRepository: z
    .string()
    .trim()
    .max(200, 'GitHub 仓库地址过长')
    .transform((value) => value
      .replace(/^https?:\/\/github\.com\//iu, '')
      .replace(/\.git$/iu, '')
      .replace(/^\/+|\/+$/gu, ''))
    .refine(
      (value) => value === '' || /^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9._-]{1,100}$/iu.test(value),
      '请填写 owner/repository 或完整 GitHub 仓库地址',
    ),
})

export function zodErrorDetails(error: z.ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'form'
    details[key] ??= []
    details[key].push(issue.message)
  }
  return details
}
