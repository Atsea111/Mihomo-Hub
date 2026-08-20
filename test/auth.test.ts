import { describe, expect, it } from 'vitest'
import { allowsInsecureDevelopment, isLocalDevelopmentHost, requireSecrets } from '../worker/lib/auth'
import type { Env } from '../worker/types'

function secretEnv(adminPassword: string, appSecret = 'a'.repeat(32)): Env {
  return { ADMIN_PASSWORD: adminPassword, APP_SECRET: appSecret } as Env
}

describe('authentication configuration', () => {
  it('requires a 12-character administrator password with letters and numbers', () => {
    expect(() => requireSecrets(secretEnv('short'))).toThrow(/ADMIN_PASSWORD/u)
    expect(() => requireSecrets(secretEnv('lettersOnlyHere'))).toThrow(/ADMIN_PASSWORD/u)
    expect(() => requireSecrets(secretEnv('987654321098'))).toThrow(/ADMIN_PASSWORD/u)
    expect(() => requireSecrets(secretEnv('Mixletters123', 'short'))).toThrow(/APP_SECRET/u)
    expect(requireSecrets(secretEnv('Mixletters123')).adminPassword).toBe('Mixletters123')
  })

  it('allows cleartext only on loopback unless LAN development is explicitly enabled', () => {
    expect(isLocalDevelopmentHost('localhost')).toBe(true)
    expect(isLocalDevelopmentHost('192.168.0.88')).toBe(false)
    expect(isLocalDevelopmentHost('mihomo.example.com')).toBe(false)
    expect(isLocalDevelopmentHost('mihomo-hub.workers.dev')).toBe(false)
    expect(allowsInsecureDevelopment(secretEnv('F7!rK2@vN9#xT4$mW8%qC3&pH6*zB5+y'), '192.168.0.88')).toBe(false)
    expect(allowsInsecureDevelopment({ ...secretEnv('F7!rK2@vN9#xT4$mW8%qC3&pH6*zB5+y'), ALLOW_INSECURE_LAN_DEV: 'true' }, '192.168.0.88')).toBe(true)
  })
})
