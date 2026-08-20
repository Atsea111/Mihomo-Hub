import { Hono, type Context } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import type { ProfileInput } from '../shared/contracts'
import { isReservedPath } from '../shared/reserved-paths'
import { clearSession, createSession, readSession, requireAuth, requireSameOrigin, requireSecrets, verifyAdminPassword } from './lib/auth'
import { generateConfig } from './lib/generator'
import { clearLoginFailures, loginRetryAfter, recordLoginFailure } from './lib/rate-limit'
import { getTemplate, getTemplateHash, listTemplates } from './lib/templates'
import { profileInputSchema, settingsSchema, zodErrorDetails } from './lib/validation'
import { verifySignedValue } from './lib/crypto'
import { D1ProfileRepository, OWNER_ID } from './repositories/d1'
import type { Env, StoredProfileInput } from './types'

type Variables = { ownerId: string }
type AppContext = Context<{ Bindings: Env; Variables: Variables }>

const app = new Hono<{ Bindings: Env; Variables: Variables }>()

app.use('*', secureHeaders())
app.use('/api/*', requireSameOrigin)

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
  const fallback = c.env.DECOY_URL || 'https://www.cloudflare.com/'
  let destination = fallback
  try {
    destination = (await new D1ProfileRepository(c.env.DB, c.env.APP_SECRET || 'not-configured').getSettings(OWNER_ID, fallback)).decoyUrl
  } catch {
    // The environment fallback keeps the camouflage route usable before migrations run.
  }
  try {
    const target = new URL(destination)
    if (!['http:', 'https:'].includes(target.protocol) || target.origin === new URL(c.req.url).origin) {
      throw new Error('Unsafe redirect')
    }
    return c.redirect(target.toString(), 302)
  } catch {
    return c.redirect('https://www.cloudflare.com/', 302)
  }
})

app.get('/api/auth/session', async (c) => {
  const session = await readSession(c)
  return c.json({ authenticated: Boolean(session) })
})

app.post('/api/auth/login', async (c) => {
  const { appSecret } = requireSecrets(c.env)
  const retryAfter = await loginRetryAfter(c.env.DB, appSecret, c.req.raw)
  if (retryAfter > 0) {
    c.header('Retry-After', String(retryAfter))
    return c.json({ error: `登录尝试过多，请在 ${Math.ceil(retryAfter / 60)} 分钟后重试` }, 429)
  }

  const body = await c.req.json().catch(() => null)
  const parsed = z.object({ password: z.string().min(1).max(256) }).safeParse(body)
  if (!parsed.success || !(await verifyAdminPassword(c.env, parsed.data.password))) {
    await recordLoginFailure(c.env.DB, appSecret, c.req.raw)
    return c.json({ error: '站点密码不正确' }, 401)
  }

  await clearLoginFailures(c.env.DB, appSecret, c.req.raw)
  await createSession(c)
  return c.json({ ok: true })
})

app.use('/api/auth/logout', requireAuth)
app.post('/api/auth/logout', (c) => {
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

app.get('/api/profiles/:id', async (c) => {
  const profile = await repository(c.env).get(c.get('ownerId'), c.req.param('id'))
  return profile ? c.json({ profile }) : c.json({ error: '配置不存在' }, 404)
})

app.post('/api/profiles', async (c) => {
  const input = await parseProfileRequest(c)
  if (input instanceof Response) return input
  const store = repository(c.env)
  if (await store.slugExists(input.slug)) return c.json({ error: '这个六位短码已经被使用' }, 409)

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
  if (await store.slugExists(input.slug, id)) return c.json({ error: '这个六位短码已经被使用' }, 409)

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
  return updated ? c.json({ ok: true }) : c.json({ error: '配置不存在' }, 404)
})

app.delete('/api/profiles/:id', async (c) => {
  const removed = await repository(c.env).remove(c.get('ownerId'), c.req.param('id'))
  return removed ? c.json({ ok: true }) : c.json({ error: '配置不存在' }, 404)
})

app.get('/api/analytics', async (c) => {
  return c.json({ analytics: await repository(c.env).getAnalytics(c.get('ownerId')) })
})

app.get('/api/settings', async (c) => {
  const fallback = c.env.DECOY_URL || 'https://www.cloudflare.com/'
  return c.json({ settings: await repository(c.env).getSettings(c.get('ownerId'), fallback) })
})

app.put('/api/settings', async (c) => {
  const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) {
    return c.json({ error: '请检查设置内容', details: zodErrorDetails(parsed.error) }, 400)
  }
  if (new URL(parsed.data.decoyUrl).origin === new URL(c.req.url).origin) {
    return c.json({ error: '伪装地址不能指向当前站点，否则会循环跳转' }, 400)
  }
  const store = repository(c.env)
  await store.saveSettings(c.get('ownerId'), parsed.data)
  const fallback = c.env.DECOY_URL || 'https://www.cloudflare.com/'
  return c.json({ settings: await store.getSettings(c.get('ownerId'), fallback) })
})

app.get('/m/:slug', async (c) => {
  const slug = c.req.param('slug').toLowerCase()
  if (!/^[a-z0-9]{6}$/u.test(slug) || isReservedPath(slug)) return c.notFound()
  const { appSecret } = requireSecrets(c.env)
  const store = repository(c.env)
  const profile = await store.getPublished(slug)
  if (!profile?.enabled) return c.notFound()

  if (profile.tokenEnabled) {
    const token = c.req.query('token') ?? ''
    const valid = Boolean(profile.tokenDigest) && (await verifySignedValue(appSecret, 'link-token', token, profile.tokenDigest!))
    if (!valid) {
      c.executionCtx.waitUntil(store.recordAccess(profile.id, 'token_failure').catch(() => undefined))
      return c.notFound()
    }
  }

  if (profile.expiresAt && new Date(profile.expiresAt).getTime() <= Date.now()) {
    c.executionCtx.waitUntil(store.recordAccess(profile.id, 'expired').catch(() => undefined))
    return c.text('This configuration link has expired.', 410)
  }

  const yaml = await store.decryptRenderedYaml(profile.renderedYamlCiphertext)
  const bytes = new TextEncoder().encode(yaml).byteLength
  c.executionCtx.waitUntil(store.recordAccess(profile.id, 'success', bytes).catch(() => undefined))
  c.header('Content-Type', 'text/yaml; charset=utf-8')
  c.header('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(profile.outputFilename)}`)
  c.header('Cache-Control', 'no-store, private')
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

export default app
