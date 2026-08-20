import type { Context, Next } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Env } from '../types'
import { decodeJson, encodeJson, secureStringEqual, signValue, verifySignedValue } from './crypto'

const SESSION_COOKIE = 'mihomo_hub_session'
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60

interface SessionPayload {
  sub: 'local-admin'
  exp: number
}

type AppContext = Context<{ Bindings: Env; Variables: { ownerId: string } }>

export function requireSecrets(env: Env): { adminPassword: string; appSecret: string } {
  if (!env.ADMIN_PASSWORD || !env.APP_SECRET || env.APP_SECRET.length < 32) {
    throw new Error('ADMIN_PASSWORD and a 32+ character APP_SECRET must be configured')
  }
  return { adminPassword: env.ADMIN_PASSWORD, appSecret: env.APP_SECRET }
}

export async function verifyAdminPassword(env: Env, candidate: string): Promise<boolean> {
  const { adminPassword, appSecret } = requireSecrets(env)
  return secureStringEqual(appSecret, 'admin-password', candidate, adminPassword)
}

export async function createSession(c: AppContext): Promise<void> {
  const { appSecret } = requireSecrets(c.env)
  const payload = encodeJson({ sub: 'local-admin', exp: Date.now() + SESSION_TTL_SECONDS * 1000 } satisfies SessionPayload)
  const signature = await signValue(appSecret, 'session', payload)
  const isHttps = new URL(c.req.url).protocol === 'https:'
  setCookie(c, SESSION_COOKIE, `${payload}.${signature}`, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
}

export function clearSession(c: AppContext): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export async function readSession(c: AppContext): Promise<SessionPayload | null> {
  const value = getCookie(c, SESSION_COOKIE)
  if (!value) return null
  const [payload, signature] = value.split('.')
  if (!payload || !signature) return null

  try {
    const { appSecret } = requireSecrets(c.env)
    if (!(await verifySignedValue(appSecret, 'session', payload, signature))) return null
    const session = decodeJson<SessionPayload>(payload)
    if (session.sub !== 'local-admin' || session.exp <= Date.now()) return null
    return session
  } catch {
    return null
  }
}

export async function requireAuth(c: AppContext, next: Next): Promise<Response | void> {
  const session = await readSession(c)
  if (!session) return c.json({ error: '请先登录' }, 401)
  c.set('ownerId', session.sub)
  await next()
}

export async function requireSameOrigin(c: AppContext, next: Next): Promise<Response | void> {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('Origin')
    if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: '请求来源无效' }, 403)
  }
  await next()
}

