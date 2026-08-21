import { describe, expect, it } from 'vitest'
import { profileInputSchema, settingsSchema } from '../worker/lib/validation'

const validInput = {
  configName: '家庭配置',
  remark: 'OpenWrt',
  templateId: 'config.yaml',
  slug: 'abc123',
  tokenEnabled: true,
  token: 'N7!qL2@vR9#xT4$mW8%kC3&pH6*zB5+y',
  expirationMode: 'never' as const,
  expirationDays: 30,
  subscriptions: [{ name: '机场1', url: 'https://example.com/sub' }],
  customRules: [],
}

describe('profile validation', () => {
  it('accepts the baseline profile and normalizes a yaml suffix', () => {
    const result = profileInputSchema.parse({ ...validInput, configName: '家庭配置.yaml' })
    expect(result.configName).toBe('家庭配置')
    expect(result.subscriptions[0]?.updateProxy).toBe('直连')
  })

  it('requires at least 10 characters when Token protection is enabled', () => {
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: true, token: '123456789' }).success).toBe(false)
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: true, token: '1234567890' }).success).toBe(true)
  })

  it('does not impose character-composition rules on a 10-character Token', () => {
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: true, token: 'aaaaaaaaaa' }).success).toBe(true)
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: true, token: '符号 token !!!' }).success).toBe(true)
  })

  it('rejects reserved system paths and obvious weak codes', () => {
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'static' }).success).toBe(false)
    expect(profileInputSchema.safeParse({ ...validInput, slug: '123456' }).success).toBe(false)
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'abc123' }).success).toBe(true)
  })

  it('accepts manual slugs from 5 to 32 characters and rejects values outside that range', () => {
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'abcde' }).success).toBe(true)
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'a'.repeat(32) }).success).toBe(true)
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'abcd' }).success).toBe(false)
    expect(profileInputSchema.safeParse({ ...validInput, slug: 'a'.repeat(33) }).success).toBe(false)
  })

  it('allows a manually chosen short slug when Token protection is disabled', () => {
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: false, token: '', slug: 'abc123' }).success).toBe(true)
    expect(profileInputSchema.safeParse({ ...validInput, tokenEnabled: false, token: '', slug: 'abcde' }).success).toBe(true)
  })

  it('requires expiration days in days mode', () => {
    expect(profileInputSchema.safeParse({ ...validInput, expirationMode: 'days', expirationDays: undefined }).success).toBe(false)
  })

  it('rejects duplicate subscription names', () => {
    expect(profileInputSchema.safeParse({
      ...validInput,
      subscriptions: [validInput.subscriptions[0], { name: '机场1', url: 'https://two.example/sub', updateProxy: '直连' }],
    }).success).toBe(false)
  })

  it('rejects cleartext HTTP subscription URLs', () => {
    expect(profileInputSchema.safeParse({
      ...validInput,
      subscriptions: [{ name: '机场1', url: 'http://example.com/sub' }],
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
  it('allows the decoy URL to be empty so the project homepage is shown', () => {
    const settings = settingsSchema.parse({
      decoyUrl: '',
      siteTitle: 'Mihomo Hub',
    })
    expect(settings.decoyUrl).toBe('')
  })

  it('accepts HTTP decoy URLs and rejects unrelated protocols', () => {
    expect(settingsSchema.safeParse({
      decoyUrl: 'https://example.com/',
      siteTitle: 'Mihomo Hub',
    }).success).toBe(true)
    expect(settingsSchema.safeParse({
      decoyUrl: 'javascript:alert(1)',
      siteTitle: 'Mihomo Hub',
    }).success).toBe(false)
  })
})
