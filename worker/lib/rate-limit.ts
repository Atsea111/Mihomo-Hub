import { signValue } from './crypto'

const WINDOW_MS = 15 * 60 * 1000
const SOURCE_MAX_ATTEMPTS = 5
const PRUNE_BATCH_SIZE = 5_000
const PRUNE_MAX_BATCHES = 10

export function clientAddress(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'local-development'
  )
}

export function clientRateLimitKey(request: Request, secret: string): Promise<string> {
  return signValue(secret, 'rate-limit-client', clientAddress(request))
}

async function attemptId(request: Request, secret: string): Promise<string> {
  return signValue(secret, 'login-ip', clientAddress(request))
}

interface ReservationRow {
  attempts: number
  blocked_until: string | null
}

function reserveStatement(
  db: D1Database,
  id: string,
  maximum: number,
  now: string,
  windowCutoff: string,
  blockedUntil: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO login_attempts (id, attempts, window_started_at, blocked_until, updated_at)
       VALUES (?, 1, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET
         attempts = CASE
           WHEN login_attempts.window_started_at <= ? THEN 1
           ELSE login_attempts.attempts + 1
         END,
         window_started_at = CASE
           WHEN login_attempts.window_started_at <= ? THEN excluded.window_started_at
           ELSE login_attempts.window_started_at
         END,
         blocked_until = CASE
           WHEN login_attempts.blocked_until > ? THEN login_attempts.blocked_until
           WHEN login_attempts.window_started_at <= ? THEN NULL
           WHEN login_attempts.attempts + 1 > ? THEN ?
           ELSE NULL
         END,
         updated_at = excluded.updated_at
       RETURNING attempts, blocked_until`,
    )
    .bind(id, now, now, windowCutoff, windowCutoff, now, windowCutoff, maximum, blockedUntil)
}

export interface LoginReservation {
  allowed: boolean
  retryAfter: number
}

export async function reserveLoginAttempt(db: D1Database, secret: string, request: Request): Promise<LoginReservation> {
  const sourceId = await attemptId(request, secret)
  const now = new Date()
  const nowIso = now.toISOString()
  const windowCutoff = new Date(now.getTime() - WINDOW_MS).toISOString()
  const blockedUntil = new Date(now.getTime() + WINDOW_MS).toISOString()
  const result = await reserveStatement(db, sourceId, SOURCE_MAX_ATTEMPTS, nowIso, windowCutoff, blockedUntil).run<ReservationRow>()
  const row = (result.results?.[0] ?? null) as ReservationRow | null
  const retryAfter = row?.blocked_until
    ? Math.max(0, Math.ceil((new Date(row.blocked_until).getTime() - now.getTime()) / 1000))
    : 0
  return { allowed: retryAfter === 0, retryAfter }
}

export async function clearLoginFailures(db: D1Database, secret: string, request: Request): Promise<void> {
  const sourceId = await attemptId(request, secret)
  await db.prepare('DELETE FROM login_attempts WHERE id = ?').bind(sourceId).run()
}

export async function pruneLoginAttempts(db: D1Database): Promise<void> {
  const retentionCutoff = new Date(Date.now() - WINDOW_MS * 2).toISOString()
  for (let batch = 0; batch < PRUNE_MAX_BATCHES; batch += 1) {
    const result = await db
      .prepare(
        `DELETE FROM login_attempts
         WHERE id IN (
           SELECT id FROM login_attempts WHERE updated_at < ? ORDER BY updated_at ASC LIMIT ?
         )`,
      )
      .bind(retentionCutoff, PRUNE_BATCH_SIZE)
      .run()
    if ((result.meta.changes ?? 0) < PRUNE_BATCH_SIZE) return
  }
}
