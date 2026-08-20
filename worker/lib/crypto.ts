const encoder = new TextEncoder()
const decoder = new TextDecoder()

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function base64UrlToArrayBuffer(value: string): ArrayBuffer {
  const bytes = base64UrlToBytes(value)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest('SHA-256', encoder.encode(`mihomo-hub:aes:v1:${secret}`))
  return crypto.subtle.importKey('raw', material, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

async function deriveHmacKey(secret: string, purpose: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(`mihomo-hub:hmac:${purpose}:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function encryptText(secret: string, plaintext: string): Promise<string> {
  const key = await deriveAesKey(secret)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plaintext))
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`
}

export async function decryptText(secret: string, value: string): Promise<string> {
  const [version, encodedIv, encodedCiphertext] = value.split('.')
  if (version !== 'v1' || !encodedIv || !encodedCiphertext) throw new Error('Unsupported encrypted value')
  const key = await deriveAesKey(secret)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64UrlToArrayBuffer(encodedIv) },
    key,
    base64UrlToArrayBuffer(encodedCiphertext),
  )
  return decoder.decode(plaintext)
}

export async function signValue(secret: string, purpose: string, value: string): Promise<string> {
  const key = await deriveHmacKey(secret, purpose)
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value))
  return bytesToBase64Url(new Uint8Array(signature))
}

export async function verifySignedValue(
  secret: string,
  purpose: string,
  value: string,
  signature: string,
): Promise<boolean> {
  try {
    const key = await deriveHmacKey(secret, purpose)
    return await crypto.subtle.verify('HMAC', key, base64UrlToArrayBuffer(signature), encoder.encode(value))
  } catch {
    return false
  }
}

export async function secureStringEqual(secret: string, purpose: string, left: string, right: string): Promise<boolean> {
  const signature = await signValue(secret, purpose, right)
  return verifySignedValue(secret, purpose, left, signature)
}

export function encodeJson(value: unknown): string {
  return bytesToBase64Url(encoder.encode(JSON.stringify(value)))
}

export function decodeJson<T>(value: string): T {
  return JSON.parse(decoder.decode(base64UrlToBytes(value))) as T
}
