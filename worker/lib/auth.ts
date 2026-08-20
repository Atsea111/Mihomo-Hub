import type { Context, Next } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Env } from '../types'
import { hasObviousCredentialPattern } from '../../shared/slug'
import { decodeJson, encodeJson, secureStringEqual, signValue, verifySignedValue } from './crypto'

const SESSION_COOKIE = 'mihomo_hub_session'
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60

interface SessionPayload {
  sub: 'local-admin'
  exp: number
  sid: string
}

type AppContext = Context<{ Bindings: Env; Variables: { ownerId: string; sessionId: string } }>

export function requireSecrets(env: Env): { adminPassword: string; appSecret: string } {
  const password = env.ADMIN_PASSWORD ?? ''
  const appSecret = env.APP_SECRET ?? ''
  if (
    password.length < 12
    || password.length > 256
    || !/[a-z]/iu.test(password)
    || !/\d/u.test(password)
    || hasObviousCredentialPattern(password)
    || appSecret.length < 32
  ) {
    throw new Error('ADMIN_PASSWORD must be 12-256 characters with letters and numbers; APP_SECRET must be 32+ characters')
  }
  return { adminPassword: password, appSecret }
}

export async function verifyAdminPassword(env: Env, candidate: string): Promise<boolean> {
  const { adminPassword, appSecret } = requireSecrets(env)
  return secureStringEqual(appSecret, 'admin-password', candidate, adminPassword)
}

export async function createSession(c: AppContext): Promise<void> {
  const { adminPassword, appSecret } = requireSecrets(c.env)
  const sid = crypto.randomUUID()
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000
  const [sessionRecordId, passwordVersion] = await Promise.all([
    signValue(appSecret, 'session-id', sid),
    signValue(appSecret, 'session-password-version', adminPassword),
  ])
  await c.env.DB.batch([
    c.env.DB
      .prepare('INSERT INTO sessions (id, owner_id, password_version, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(sessionRecordId, 'local-admin', passwordVersion, new Date(expiresAt).toISOString(), new Date().toISOString()),
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(new Date().toISOString()),
  ])
  const payload = encodeJson({ sub: 'local-admin', exp: expiresAt, sid } satisfies SessionPayload)
  const signature = await signValue(appSecret, 'session', payload)
  const url = new URL(c.req.url)
  const secure = url.protocol === 'https:' || !allowsInsecureDevelopment(c.env, url.hostname)
  setCookie(c, SESSION_COOKIE, `${payload}.${signature}`, {
    httpOnly: true,
    secure,
    sameSite: 'Strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
}

export function clearSession(c: AppContext): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export async function revokeSession(c: AppContext): Promise<void> {
  const { appSecret } = requireSecrets(c.env)
  const id = await signValue(appSecret, 'session-id', c.get('sessionId'))
  await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run()
}

export function isLocalDevelopmentHost(hostname: string): boolean {
  return hostname === 'localhost'
    || hostname === '::1'
    || /^127\./u.test(hostname)
}

export function allowsInsecureDevelopment(env: Env, hostname: string): boolean {
  if (isLocalDevelopmentHost(hostname)) return true
  if (env.ALLOW_INSECURE_LAN_DEV !== 'true') return false
  return /^10\./u.test(hostname)
    || /^192\.168\./u.test(hostname)
    || /^172\.(?:1[6-9]|2\d|3[01])\./u.test(hostname)
}

export async function readSession(c: AppContext): Promise<SessionPayload | null> {
  const value = getCookie(c, SESSION_COOKIE)
  if (!value) return null
  const [payload, signature] = value.split('.')
  if (!payload || !signature) return null

  try {
    const { adminPassword, appSecret } = requireSecrets(c.env)
    if (!(await verifySignedValue(appSecret, 'session', payload, signature))) return null
    const session = decodeJson<SessionPayload>(payload)
    if (session.sub !== 'local-admin' || session.exp <= Date.now() || typeof session.sid !== 'string') return null
    const [sessionRecordId, currentPasswordVersion] = await Promise.all([
      signValue(appSecret, 'session-id', session.sid),
      signValue(appSecret, 'session-password-version', adminPassword),
    ])
    const record = await c.env.DB
      .prepare('SELECT password_version, expires_at FROM sessions WHERE id = ? AND owner_id = ?')
      .bind(sessionRecordId, session.sub)
      .first<{ password_version: string; expires_at: string }>()
    if (!record || new Date(record.expires_at).getTime() <= Date.now()) return null
    if (!(await secureStringEqual(appSecret, 'session-version-compare', currentPasswordVersion, record.password_version))) return null
    return session
  } catch {
    return null
  }
}

export async function requireAuth(c: AppContext, next: Next): Promise<Response | void> {
  const session = await readSession(c)
  if (!session) return c.json({ error: '请先登录' }, 401)
  c.set('ownerId', session.sub)
  c.set('sessionId', session.sid)
  await next()
}

export async function requireSameOrigin(c: AppContext, next: Next): Promise<Response | void> {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('Origin')
    const requestedByApp = c.req.header('X-Mihomo-Hub') === '1'
    if (origin !== new URL(c.req.url).origin || !requestedByApp) return c.json({ error: '请求来源无效' }, 403)
  }
  await next()
}
