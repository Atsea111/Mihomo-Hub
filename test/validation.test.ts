import { describe, expect, it } from 'vitest'
import { profileInputSchema, settingsSchema } from '../worker/lib/validation'

const validInput = {
  configName: '家庭配置',
  remark: 'OpenWrt',
  templateId: 'config.yaml',
  slug: 'abc123',
  tokenEnabled: false,
  token: '',
  expirationMode: 'never' as const,
  expirationDays: 30,
  subscriptions: [{ name: '机场1', url: 'https://example.com/sub' }],
  customRules: [],
}

describe('profile validation', () => {
  it('accepts the baseline profile and normalizes a yaml suffix', () => {
    const result = profileInputSchema.parse({ ...validInput, configName: '家庭配置.yaml' })
    expect(result.configName).toBe('家庭配置')
  })

  it('requires a token when protection is enabled', () => {
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: true, token: '123' }).success).toBe(false)
  })

  it('rejects reserved system paths and obvious weak codes', () => {
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'static' }).success).toBe(false)
    expect(profileInputSchema.safeParse({ ...validInput, slug: '123456' }).success).toBe(false)
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'abc123' }).success).toBe(true)
  })

  it('requires expiration days in days mode', () => {
    expect(profileInputSchema.safeParse({ ...validInput, expirationMode: 'days', expirationDays: undefined }).success).toBe(false)
  })

  it('rejects duplicate subscription names', () => {
    expect(profileInputSchema.safeParse({
      ...validInput,
      subscriptions: [validInput.subscriptions[0], { name: '机场1', url: 'https://two.example/sub' }],
    }).success).toBe(false)
  })

  it('validates IP ranges instead of accepting out-of-range CIDR values', () => {
    expect(profileInputSchema.safeParse({
      ...validInput,
      customRules: [{ type: 'IP-CIDR', value: '999.1.1.1/99', policy: '直连' }],
    }).success).toBe(false)
    expect(profileInputSchema.safeParse({
      ...validInput,
      customRules: [{ type: 'IP-CIDR6', value: '2001:db8::/129', policy: '直连' }],
    }).success).toBe(false)
  })

  it('accepts valid IPv4 and IPv6 CIDR rules', () => {
    expect(profileInputSchema.safeParse({
      ...validInput,
      customRules: [
        { type: 'IP-CIDR', value: '192.0.2.0/24', policy: '直连' },
        { type: 'IP-CIDR6', value: '2001:db8::/32', policy: '直连' },
      ],
    }).success).toBe(true)
  })
})

describe('site settings validation', () => {
  it('normalizes a full GitHub URL to owner/repository', () => {
    const settings = settingsSchema.parse({
      decoyUrl: 'https://example.com/',
      siteTitle: 'Mihomo Hub',
      githubRepository: 'https://github.com/example/mihomo-hub.git',
    })
    expect(settings.githubRepository).toBe('example/mihomo-hub')
  })

  it('allows an empty repository and rejects unrelated URLs', () => {
    expect(settingsSchema.safeParse({
      decoyUrl: 'https://example.com/',
      siteTitle: 'Mihomo Hub',
      githubRepository: '',
    }).success).toBe(true)
    expect(settingsSchema.safeParse({
      decoyUrl: 'https://example.com/',
      siteTitle: 'Mihomo Hub',
      githubRepository: 'https://example.com/not-github',
    }).success).toBe(false)
  })
})
