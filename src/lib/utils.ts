import type { ProfileSummary } from '../../shared/contracts'
import { isReservedPath } from '../../shared/reserved-paths'

const SLUG_ALPHABET = 'abcdefghijkmnopqrstuvwxyz23456789'
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

export function randomString(length: number, alphabet: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('')
}

export function randomSlug(): string {
  let slug: string
  do {
    slug = randomString(6, SLUG_ALPHABET)
  } while (isReservedPath(slug))
  return slug
}
export const randomToken = (): string => randomString(24, TOKEN_ALPHABET)

export function profileUrl(profile: Pick<ProfileSummary, 'slug' | 'tokenEnabled' | 'token'>): string {
  const url = new URL(`/m/${profile.slug}`, window.location.origin)
  if (profile.tokenEnabled && profile.token) url.searchParams.set('token', profile.token)
  return url.toString()
}

export function formatDate(value: string | null, includeTime = true): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(value))
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

export function remainingDays(expiresAt: string | null): number | null {
  if (!expiresAt) return null
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000))
}

export async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    textarea.remove()
  }
}
