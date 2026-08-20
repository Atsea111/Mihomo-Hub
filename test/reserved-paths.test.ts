import { describe, expect, it } from 'vitest'
import { isReservedPath, normalizeReservedPath, reservedPathReason } from '../shared/reserved-paths'
import { randomSlug } from '../src/lib/utils'

describe('reserved paths', () => {
  it('normalizes current and future short-link routes consistently', () => {
    expect(normalizeReservedPath('/m/DASHBOARD?token=test')).toBe('dashboard')
    expect(normalizeReservedPath('/dashboard')).toBe('dashboard')
    expect(reservedPathReason('/m/dashboard')).toBe('system')
    expect(reservedPathReason('/dashboard')).toBe('system')
  })

  it('reserves system paths and weak six-character codes', () => {
    expect(isReservedPath('static')).toBe(true)
    expect(isReservedPath('000000')).toBe(true)
    expect(isReservedPath('654321')).toBe(true)
    expect(isReservedPath('abc123')).toBe(false)
  })

  it('never returns a reserved value from the random slug generator', () => {
    for (let index = 0; index < 2_000; index += 1) {
      expect(isReservedPath(randomSlug())).toBe(false)
    }
  })
})
