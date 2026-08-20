import { describe, expect, it } from 'vitest'
import { decryptText, encryptText, secureStringEqual, signValue, verifySignedValue } from '../worker/lib/crypto'

const secret = 'this-is-a-test-secret-with-more-than-32-characters'

describe('encryption helpers', () => {
  it('encrypts and decrypts sensitive values', async () => {
    const encrypted = await encryptText(secret, 'https://example.com/sub?token=private')
    expect(encrypted).not.toContain('private')
    await expect(decryptText(secret, encrypted)).resolves.toBe('https://example.com/sub?token=private')
  })

  it('validates HMAC tokens without storing plaintext', async () => {
    const digest = await signValue(secret, 'link-token', 'correct-token')
    await expect(verifySignedValue(secret, 'link-token', 'correct-token', digest)).resolves.toBe(true)
    await expect(verifySignedValue(secret, 'link-token', 'wrong-token', digest)).resolves.toBe(false)
    await expect(secureStringEqual(secret, 'password', 'same', 'same')).resolves.toBe(true)
  })
})

