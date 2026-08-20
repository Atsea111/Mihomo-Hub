export const RULE_TYPES = [
  'DOMAIN',
  'DOMAIN-SUFFIX',
  'DOMAIN-KEYWORD',
  'IP-CIDR',
  'IP-CIDR6',
] as const

export type RuleType = (typeof RULE_TYPES)[number]
export type ExpirationMode = 'never' | 'days'
export type ProfileStatus = 'active' | 'expired' | 'disabled'

export interface SubscriptionInput {
  name: string
  url: string
}

export interface CustomRuleInput {
  type: RuleType
  value: string
  policy: string
}

export interface ProfileInput {
  configName: string
  remark: string
  templateId: string
  slug: string
  tokenEnabled: boolean
  token: string
  expirationMode: ExpirationMode
  expirationDays?: number
  subscriptions: SubscriptionInput[]
  customRules: CustomRuleInput[]
}

export interface TemplateInfo {
  id: string
  name: string
  policies: string[]
  compatible: boolean
}

export interface ProfileSummary {
  id: string
  configName: string
  outputFilename: string
  remark: string
  slug: string
  templateId: string
  tokenEnabled: boolean
  token: string
  expirationMode: ExpirationMode
  expiresAt: string | null
  enabled: boolean
  status: ProfileStatus
  subscriptionCount: number
  totalRequests: number
  totalBytes: number
  lastAccessedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ProfileDetail extends ProfileSummary {
  subscriptions: SubscriptionInput[]
  customRules: CustomRuleInput[]
  templateHash: string
}

export interface AnalyticsDay {
  day: string
  successfulRequests: number
  responseBytes: number
  tokenFailures: number
  expiredRequests: number
}

export interface AnalyticsData {
  totals: {
    profiles: number
    activeProfiles: number
    expiredProfiles: number
    successfulRequests: number
    responseBytes: number
    tokenFailures: number
    expiredRequests: number
  }
  days: AnalyticsDay[]
  topProfiles: Array<{
    id: string
    configName: string
    remark: string
    successfulRequests: number
  }>
}

export interface SiteSettings {
  decoyUrl: string
  siteTitle: string
  githubRepository: string
}

export interface ApiError {
  error: string
  details?: Record<string, string[]>
}
