import { Hono, type Context } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import type { ProfileInput } from '../shared/contracts'
import { isReservedPath } from '../shared/reserved-paths'
import { allowsInsecureDevelopment, clearSession, createSession, readSession, requireAuth, requireSameOrigin, requireSecrets, revokeSession, verifyAdminPassword } from './lib/auth'
import { generateConfig } from './lib/generator'
import { clearLoginFailures, clientRateLimitKey, pruneLoginAttempts, reserveLoginAttempt } from './lib/rate-limit'
import { getTemplate, getTemplateHash, listTemplates } from './lib/templates'
import { generateAvailableSlug } from './lib/slug'
import { profileInputSchema, settingsSchema, zodErrorDetails } from './lib/validation'
import { verifySignedValue } from './lib/crypto'
import { randomSlug } from '../shared/slug'
import { D1ProfileRepository, OWNER_ID } from './repositories/d1'
import type { Env, StoredProfileInput } from './types'

type Variables = { ownerId: string; sessionId: string }
type AppContext = Context<{ Bindings: Env; Variables: Variables }>

export const app = new Hono<{ Bindings: Env; Variables: Variables }>()

app.use('*', secureHeaders())
app.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  if (url.protocol === 'http:' && !allowsInsecureDevelopment(c.env, url.hostname)) {
    if (['GET', 'HEAD'].includes(c.req.method)) {
      url.protocol = 'https:'
      return c.redirect(url.toString(), 308)
    }
    return c.json({ error: '管理操作必须使用 HTTPS' }, 400)
  }
  await next()
})
app.use('/api/*', requireSameOrigin)
app.use('/api/*', async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store, private')
  c.header('Pragma', 'no-cache')
})

let decoyCache: { value: string; expiresAt: number } | null = null

async function serveSpaAsset(c: AppContext): Promise<Response> {
  const asset = await c.env.ASSETS.fetch(c.req.raw)
  return new Response(asset.body, {
    status: asset.status,
    statusText: asset.statusText,
    headers: new Headers(asset.headers),
  })
}

async function enforcePublicRateLimit(c: AppContext, scope: 'home' | 'profile'): Promise<Response | null> {
  const { appSecret } = requireSecrets(c.env)
  const clientKey = await clientRateLimitKey(c.req.raw, appSecret)
  const client = await c.env.PUBLIC_RATE_LIMIT.limit({ key: `${scope}:${clientKey}` })
  if (!client.success) {
    c.header('Retry-After', '60')
    return c.json({ error: '请求过于频繁，请稍后重试' }, 429)
  }
  const globalLimiter = scope === 'home' ? c.env.HOME_GLOBAL_RATE_LIMIT : c.env.PUBLIC_GLOBAL_RATE_LIMIT
  const global = await globalLimiter.limit({ key: `mihomo-hub-${scope}` })
  if (global.success) return null
  c.header('Retry-After', '60')
  return c.json({ error: '请求过于频繁，请稍后重试' }, 429)
}

function recordAccess(
  c: AppContext,
  store: D1ProfileRepository,
  profileId: string,
  kind: 'success' | 'token_failure' | 'expired',
  bytes = 0,
): void {
  c.executionCtx.waitUntil((async () => {
    const eventLimiter = kind === 'token_failure' ? c.env.STATS_FAILURE_RATE_LIMIT : c.env.STATS_WRITE_RATE_LIMIT
    const eventAllowance = await eventLimiter.limit({ key: `${profileId}:${kind}` })
    if (!eventAllowance.success) return
    const globalAllowance = await c.env.STATS_GLOBAL_RATE_LIMIT.limit({ key: 'mihomo-hub-stats-global' })
    if (globalAllowance.success) await store.recordAccess(profileId, kind, bytes)
  })().catch(() => undefined))
}

type JsonReadResult = { ok: true; value: unknown } | { ok: false; tooLarge: boolean }

async function readLimitedJson(request: Request, maximumBytes: number): Promise<JsonReadResult> {
  const contentLength = Number(request.headers.get('Content-Length'))
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) return { ok: false, tooLarge: true }
  if (!request.body) return { ok: false, tooLarge: false }

  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maximumBytes) {
      await reader.cancel()
      return { ok: false, tooLarge: true }
    }
    text += decoder.decode(value, { stream: true })
  }
  text += decoder.decode()
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false, tooLarge: false }
  }
}

function repository(env: Env): D1ProfileRepository {
  const { appSecret } = requireSecrets(env)
  return new D1ProfileRepository(env.DB, appSecret)
}

function expiresAtFor(input: ProfileInput): string | null {
  if (input.expirationMode === 'never') return null
  return new Date(Date.now() + (input.expirationDays ?? 1) * 86_400_000).toISOString()
}

async function prepareProfile(input: ProfileInput): Promise<StoredProfileInput> {
  const template = getTemplate(input.templateId)
  const renderedYaml = generateConfig({
    template,
    subscriptions: input.subscriptions,
    customRules: input.customRules,
  })
  return {
    ...input,
    outputFilename: `${input.configName}.yaml`,
    templateHash: await getTemplateHash(template.source),
    expiresAt: expiresAtFor(input),
    renderedYaml,
  }
}

async function parseProfileRequest(c: AppContext): Promise<ProfileInput | Response> {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: '请求内容不是有效的 JSON' }, 400)
  }
  const result = profileInputSchema.safeParse(body)
  if (!result.success) {
    return c.json({ error: '请检查表单内容', details: zodErrorDetails(result.error) }, 400)
  }
  return result.data
}

app.get('/', async (c) => {
  const limited = await enforcePublicRateLimit(c, 'home')
  if (limited) return limited
  let destination = ''
  if (decoyCache && decoyCache.expiresAt > Date.now()) {
    destination = decoyCache.value
  } else {
    try {
      destination = (await new D1ProfileRepository(c.env.DB, c.env.APP_SECRET || 'not-configured').getSettings(OWNER_ID)).decoyUrl
      decoyCache = { value: destination, expiresAt: Date.now() + 60_000 }
    } catch {
      // The public home page remains available before migrations run.
    }
  }
  if (destination) {
    try {
      const target = new URL(destination)
      if (!['http:', 'https:'].includes(target.protocol) || target.origin === new URL(c.req.url).origin) {
        throw new Error('Unsafe redirect')
      }
      return c.redirect(target.toString(), 302)
    } catch {
      // Invalid legacy values fall back to the project home page.
    }
  }
  return serveSpaAsset(c)
})

app.get('/config', serveSpaAsset)
app.get('/config/*', serveSpaAsset)

app.get('/api/auth/session', async (c) => {
  const session = await readSession(c)
  return c.json({ authenticated: Boolean(session) })
})

app.post('/api/auth/login', async (c) => {
  const { appSecret } = requireSecrets(c.env)
  const edgeKey = await clientRateLimitKey(c.req.raw, appSecret)
  const edgeAllowance = await c.env.LOGIN_RATE_LIMIT.limit({ key: edgeKey })
  if (!edgeAllowance.success) {
    c.header('Retry-After', '60')
    return c.json({ error: '登录尝试过多，请在 1 分钟后重试' }, 429)
  }
  const globalAllowance = await c.env.LOGIN_GLOBAL_RATE_LIMIT.limit({ key: 'mihomo-hub-login' })
  if (!globalAllowance.success) {
    c.header('Retry-After', '60')
    return c.json({ error: '登录服务繁忙，请在 1 分钟后重试' }, 429)
  }
  const reservation = await reserveLoginAttempt(c.env.DB, appSecret, c.req.raw)
  if (!reservation.allowed) {
    const retryAfter = Math.max(60, reservation.retryAfter)
    c.header('Retry-After', String(retryAfter))
    return c.json({ error: `登录尝试过多，请在 ${Math.ceil(retryAfter / 60)} 分钟后重试` }, 429)
  }

  const body = await readLimitedJson(c.req.raw, 1024)
  if (!body.ok && body.tooLarge) return c.json({ error: '登录请求内容过大' }, 413)
  const parsed = z.object({ password: z.string().min(1).max(256) }).safeParse(body.ok ? body.value : null)
  if (!parsed.success || !(await verifyAdminPassword(c.env, parsed.data.password))) {
    return c.json({ error: '站点密码不正确' }, 401)
  }

  await clearLoginFailures(c.env.DB, appSecret, c.req.raw)
  c.executionCtx.waitUntil(pruneLoginAttempts(c.env.DB).catch(() => undefined))
  await createSession(c)
  return c.json({ ok: true })
})

app.use('/api/auth/logout', requireAuth)
app.post('/api/auth/logout', async (c) => {
  await revokeSession(c)
  clearSession(c)
  return c.json({ ok: true })
})

for (const path of ['/api/templates', '/api/profiles', '/api/analytics', '/api/settings']) {
  app.use(path, requireAuth)
  app.use(`${path}/*`, requireAuth)
}

app.get('/api/templates', (c) => c.json({ templates: listTemplates() }))

app.get('/api/profiles', async (c) => {
  const profiles = await repository(c.env).list(c.get('ownerId'))
  return c.json({ profiles })
})

app.get('/api/profiles/random-slug', async (c) => {
  const store = repository(c.env)
  const length = c.req.query('length') === '32' ? 32 : 6
  const slug = await generateAvailableSlug((candidate) => store.slugExists(candidate), () => randomSlug(length))
  if (slug) return c.json({ slug })
  return c.json({ error: '暂时无法生成可用短码，请稍后重试' }, 503)
})

app.get('/api/profiles/:id', async (c) => {
  const profile = await repository(c.env).get(c.get('ownerId'), c.req.param('id'))
  return profile ? c.json({ profile }) : c.json({ error: '配置不存在' }, 404)
})

app.post('/api/profiles', async (c) => {
  const input = await parseProfileRequest(c)
  if (input instanceof Response) return input
  const store = repository(c.env)
  if (await store.slugExists(input.slug)) return c.json({ error: '这个配置短码已经被使用' }, 409)

  try {
    const id = await store.create(c.get('ownerId'), await prepareProfile(input))
    const profile = await store.get(c.get('ownerId'), id)
    return c.json({ profile }, 201)
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : '配置生成失败' }, 400)
  }
})

app.put('/api/profiles/:id', async (c) => {
  const input = await parseProfileRequest(c)
  if (input instanceof Response) return input
  const id = c.req.param('id')
  const store = repository(c.env)
  if (await store.slugExists(input.slug, id)) return c.json({ error: '这个配置短码已经被使用' }, 409)

  try {
    const updated = await store.update(c.get('ownerId'), id, await prepareProfile(input))
    if (!updated) return c.json({ error: '配置不存在' }, 404)
    return c.json({ profile: await store.get(c.get('ownerId'), id) })
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : '配置生成失败' }, 400)
  }
})

app.patch('/api/profiles/:id/status', async (c) => {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: '状态参数无效' }, 400)
  const updated = await repository(c.env).setEnabled(c.get('ownerId'), c.req.param('id'), parsed.data.enabled)
  return updated ? c.json({ ok: true }) : c.json({ error: parsed.data.enabled ? '请先编辑并保存该配置，更新访问凭据后再启用' : '配置不存在' }, 409)
})

app.delete('/api/profiles/:id', async (c) => {
  const removed = await repository(c.env).remove(c.get('ownerId'), c.req.param('id'))
  return removed ? c.json({ ok: true }) : c.json({ error: '配置不存在' }, 404)
})

app.get('/api/analytics', async (c) => {
  return c.json({ analytics: await repository(c.env).getAnalytics(c.get('ownerId')) })
})

app.get('/api/settings', async (c) => {
  return c.json({ settings: await repository(c.env).getSettings(c.get('ownerId')) })
})

app.put('/api/settings', async (c) => {
  const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    return c.json({ error: '请检查设置内容', details: zodErrorDetails(parsed.error) }, 400)
  }
  if (parsed.data.decoyUrl && new URL(parsed.data.decoyUrl).origin === new URL(c.req.url).origin) {
    return c.json({ error: '伪装地址不能指向当前站点，否则会循环跳转' }, 400)
  }
  const store = repository(c.env)
  await store.saveSettings(c.get('ownerId'), parsed.data)
  decoyCache = null
  return c.json({ settings: await store.getSettings(c.get('ownerId')) })
})

app.get('/m/:slug', async (c) => {
  const slug = c.req.param('slug').toLowerCase()
  if (!/^[a-z0-9]{5,32}$/u.test(slug) || isReservedPath(slug)) return c.notFound()
  const limited = await enforcePublicRateLimit(c, 'profile')
  if (limited) return limited
  const { appSecret } = requireSecrets(c.env)
  const store = repository(c.env)
  const profile = await store.getPublished(slug)
  if (!profile?.enabled || profile.credentialVersion !== 1) return c.notFound()

  if (profile.tokenEnabled) {
    const authorization = c.req.header('Authorization') ?? ''
    const bearerToken = authorization.match(/^Bearer\s+(.+)$/iu)?.[1] ?? ''
    const token = bearerToken || c.req.query('token') || ''
    const valid = Boolean(profile.tokenDigest) && (await verifySignedValue(appSecret, 'link-token', token, profile.tokenDigest!))
    if (!valid) {
      recordAccess(c, store, profile.id, 'token_failure')
      return c.notFound()
    }
  }

  if (profile.expiresAt && new Date(profile.expiresAt).getTime() <= Date.now()) {
    recordAccess(c, store, profile.id, 'expired')
    return c.text('This configuration link has expired.', 410)
  }

  const yaml = await store.decryptRenderedYaml(profile.renderedYamlCiphertext)
  const bytes = new TextEncoder().encode(yaml).byteLength
  recordAccess(c, store, profile.id, 'success', bytes)
  c.header('Content-Type', 'text/yaml; charset=utf-8')
  c.header('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(profile.outputFilename)}`)
  c.header('Cache-Control', 'no-store, private')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  return c.body(yaml)
})

app.notFound((c) => c.json({ error: 'Not Found' }, 404))

app.onError((error, c) => {
  console.error(error instanceof Error ? error.message : error)
  if (error instanceof Error && /no such table|D1_ERROR/u.test(error.message)) {
    return c.json({ error: '数据库尚未初始化，请先执行本地 D1 迁移' }, 503)
  }
  if (error instanceof Error && /ADMIN_PASSWORD|APP_SECRET/u.test(error.message)) {
    return c.json({ error: error.message }, 503)
  }
  return c.json({ error: '服务器处理请求时发生错误' }, 500)
})

const worker: ExportedHandler<Env> = {
  fetch: (request, env, executionContext) => app.fetch(request, env, executionContext),
  scheduled: (_controller, env, executionContext) => {
    executionContext.waitUntil(pruneLoginAttempts(env.DB))
  },
}

export default worker
