import { describe, expect, it, vi } from 'vitest'
import { generateAvailableSlug } from '../worker/lib/slug'

describe('available slug generation', () => {
  it('skips existing database slugs and returns the next free candidate', async () => {
    const candidates = ['used01', 'used02', 'free03']
    const generate = vi.fn(() => candidates.shift() ?? 'unused')
    const exists = vi.fn(async (slug: string) => slug.startsWith('used'))

    await expect(generateAvailableSlug(exists, generate)).resolves.toBe('free03')
    expect(exists).toHaveBeenCalledTimes(3)
  })

  it('stops after the configured attempt limit', async () => {
    await expect(generateAvailableSlug(async () => true, () => 'always', 3)).resolves.toBeNull()
  })
})
