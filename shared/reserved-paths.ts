export const RESERVED_SYSTEM_PATHS = [
  'admin',
  'api',
  'assets',
  'auth',
  'config',
  'dashboard',
  'favicon.ico',
  'health',
  'login',
  'logout',
  'm',
  'robots.txt',
  'setup',
  'static',
  'status',
  'user',
  'users',
  'workers',
  'root',
  'd',
  'c',
] as const

export const RESERVED_WEAK_CODES = [
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '012345',
  '123456',
  '234567',
  '345678',
  '456789',
  '543210',
  '654321',
  '765432',
  '876543',
  '987654',
  'aaaaaa',
  'abcdef',
  'qwerty',
] as const

export type ReservedPathReason = 'system' | 'weak' | null

const systemPaths = new Set<string>(RESERVED_SYSTEM_PATHS)
const weakCodes = new Set<string>(RESERVED_WEAK_CODES)

/**
 * Accepts a bare code as well as a future root path or current /m/ path.
 * Keeping normalization here lets future short-link routes reuse the same list.
 */
export function normalizeReservedPath(value: string): string {
  const path = value.trim().toLowerCase().split(/[?#]/u, 1)[0].replace(/^\/+|\/+$/gu, '')
  return path.startsWith('m/') ? path.slice(2).replace(/^\/+|\/+$/gu, '') : path
}

export function reservedPathReason(value: string): ReservedPathReason {
  const normalized = normalizeReservedPath(value)
  if (systemPaths.has(normalized)) return 'system'
  if (weakCodes.has(normalized)) return 'weak'
  return null
}

export function isReservedPath(value: string): boolean {
  return reservedPathReason(value) !== null
}
