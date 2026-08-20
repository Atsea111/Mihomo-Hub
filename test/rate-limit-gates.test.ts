import { describe, expect, it, vi } from 'vitest'
import { app } from '../worker/index'
import type { Env } from '../worker/types'

const strongPassword = 'F7!rK2@vN9#xT4-mW8_qC3%pH6-zB5+y'

function rateLimit(result: boolean) {
  return { limit: vi.fn(async () => ({ success: result })) } as unknown as RateLimit
}

function environment(overrides: Partial<Env>): Env {
  return {
    ADMIN_PASSWORD: strongPassword,
    APP_SECRET: '0123456789abcdef'.repeat(4),
    ALLOW_INSECURE_LAN_DEV: 'false',
    DB: { prepare: vi.fn(() => { throw new Error('D1 must not be reached') }) } as unknown as D1Database,
    ASSETS: {} as Fetcher,
    LOGIN_RATE_LIMIT: rateLimit(true),
    LOGIN_GLOBAL_RATE_LIMIT: rateLimit(true),
    PUBLIC_RATE_LIMIT: rateLimit(true),
    PUBLIC_GLOBAL_RATE_LIMIT: rateLimit(true),
    HOME_GLOBAL_RATE_LIMIT: rateLimit(true),
    STATS_WRITE_RATE_LIMIT: rateLimit(true),
    STATS_FAILURE_RATE_LIMIT: rateLimit(true),
    STATS_GLOBAL_RATE_LIMIT: rateLimit(true),
    ...overrides,
  }
}

describe('outer rate-limit gates', () => {
  it('does not touch the global limiter or D1 when the client login limiter rejects', async () => {
    const client = rateLimit(false)
    const global = rateLimit(true)
    const env = environment({ LOGIN_RATE_LIMIT: client, LOGIN_GLOBAL_RATE_LIMIT: global })
    const response = await app.request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost',
        'X-Mihomo-Hub': '1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password: strongPassword }),
    }, env)

    expect(response.status).toBe(429)
    expect(global.limit).not.toHaveBeenCalled()
    expect(env.DB.prepare).not.toHaveBeenCalled()
  })

  it('does not consume the shared home budget or query D1 after a client rejection', async () => {
    const client = rateLimit(false)
    const homeGlobal = rateLimit(true)
    const env = environment({ PUBLIC_RATE_LIMIT: client, HOME_GLOBAL_RATE_LIMIT: homeGlobal })
    const response = await app.request('http://localhost/', undefined, env)

    expect(response.status).toBe(429)
    expect(homeGlobal.limit).not.toHaveBeenCalled()
    expect(env.DB.prepare).not.toHaveBeenCalled()
  })
})
