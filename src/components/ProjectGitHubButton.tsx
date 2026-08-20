import { Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PROJECT_API_URL, PROJECT_URL } from '../../shared/site-config'
import { GitHubIcon } from './GitHubIcon'

export function ProjectGitHubButton() {
  const [stars, setStars] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(PROJECT_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
      .then(async (response): Promise<{ stargazers_count?: unknown }> => {
        if (!response.ok) throw new Error('GitHub request failed')
        return response.json() as Promise<{ stargazers_count?: unknown }>
      })
      .then((data) => {
        if (typeof data.stargazers_count === 'number') setStars(data.stargazers_count)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  return (
    <a className="github-button" href={PROJECT_URL} target="_blank" rel="noreferrer" title="在 GitHub 查看项目">
      <GitHubIcon size={17} />
      <span className="github-label">GitHub</span>
      <span className="github-stars"><Star size={13} />{stars === null ? 'Star' : stars.toLocaleString('en-US')}</span>
    </a>
  )
}
