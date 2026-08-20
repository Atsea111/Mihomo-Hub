import { signValue } from './crypto'

const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 5

function clientAddress(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'local-development'
  )
}

async function attemptId(request: Request, secret: string): Promise<string> {
  return signValue(secret, 'login-ip', clientAddress(request))
}

export async function loginRetryAfter(db: D1Database, secret: string, request: Request): Promise<number> {
  const id = await attemptId(request, secret)
  const row = await db
    .prepare('SELECT blocked_until FROM login_attempts WHERE id = ?')
    .bind(id)
    .first<{ blocked_until: string | null }>()
  if (!row?.blocked_until) return 0
  return Math.max(0, Math.ceil((new Date(row.blocked_until).getTime() - Date.now()) / 1000))
}

export async function recordLoginFailure(db: D1Database, secret: string, request: Request): Promise<void> {
  const id = await attemptId(request, secret)
  const now = new Date()
  const row = await db
    .prepare('SELECT attempts, window_started_at FROM login_attempts WHERE id = ?')
    .bind(id)
    .first<{ attempts: number; window_started_at: string }>()
  const windowExpired = !row || now.getTime() - new Date(row.window_started_at).getTime() > WINDOW_MS
  const attempts = windowExpired ? 1 : Number(row.attempts) + 1
  const windowStartedAt = windowExpired ? now.toISOString() : row.window_started_at
  const blockedUntil = attempts >= MAX_ATTEMPTS ? new Date(now.getTime() + WINDOW_MS).toISOString() : null

  await db
    .prepare(
      `INSERT INTO login_attempts (id, attempts, window_started_at, blocked_until, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         attempts = excluded.attempts,
         window_started_at = excluded.window_started_at,
         blocked_until = excluded.blocked_until,
         updated_at = excluded.updated_at`,
    )
    .bind(id, attempts, windowStartedAt, blockedUntil, now.toISOString())
    .run()
}

export async function clearLoginFailures(db: D1Database, secret: string, request: Request): Promise<void> {
  const id = await attemptId(request, secret)
  await db.prepare('DELETE FROM login_attempts WHERE id = ?').bind(id).run()
}

