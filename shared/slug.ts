import { isReservedPath } from './reserved-paths'

const SLUG_ALPHABET = 'abcdefghijkmnopqrstuvwxyz23456789'

function randomCharacters(length: number): string {
  let result = ''
  const ceiling = Math.floor(256 / SLUG_ALPHABET.length) * SLUG_ALPHABET.length
  while (result.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length - result.length + 4))
    for (const byte of bytes) {
      if (byte >= ceiling) continue
      result += SLUG_ALPHABET[byte % SLUG_ALPHABET.length]
      if (result.length === length) break
    }
  }
  return result
}

export function randomSlug(length = 6): string {
  if (!Number.isInteger(length) || length < 5 || length > 32) throw new Error('Invalid slug length')
  let slug: string
  do {
    slug = randomCharacters(length)
  } while (isReservedPath(slug))
  return slug
}

export function hasObviousCredentialPattern(value: string): boolean {
  const normalized = value.normalize('NFKC').toLowerCase()
  if (/^(.{1,8})\1{2,}$/u.test(normalized)) return true
  if (['password', 'adminadmin', 'administrator', 'mihomohub', 'qwerty', 'letmein', '123456'].some((word) => normalized.includes(word))) return true

  const sequences = [
    '0123456789abcdefghijklmnopqrstuvwxyz',
    '9876543210zyxwvutsrqponmlkjihgfedcba',
    'qwertyuiopasdfghjklzxcvbnm',
    'mnbvcxzlkjhgfdsaqpoiuytrewq',
  ]
  for (let index = 0; index <= normalized.length - 6; index += 1) {
    const part = normalized.slice(index, index + 6)
    if (sequences.some((sequence) => sequence.includes(part))) return true
  }
  return false
}
