import { randomSlug } from '../../shared/slug'

export async function generateAvailableSlug(
  slugExists: (slug: string) => Promise<boolean>,
  generate: () => string = randomSlug,
  maxAttempts = 100,
): Promise<string | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const slug = generate()
    if (!(await slugExists(slug))) return slug
  }
  return null
}
