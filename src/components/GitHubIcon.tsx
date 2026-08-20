import type { SVGProps } from 'react'

export function GitHubIcon({ size = 18, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      {...props}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3.28-.36 6.72-1.61 6.72-7.05a5.49 5.49 0 0 0-1.5-3.81 5.12 5.12 0 0 0-.09-3.81s-1.18-.38-3.88 1.46a13.38 13.38 0 0 0-7 0C5.55 2.3 4.37 2.68 4.37 2.68a5.12 5.12 0 0 0-.09 3.81 5.49 5.49 0 0 0-1.5 3.78c0 5.42 3.44 6.69 6.72 7.05A4.8 4.8 0 0 0 9 18v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  )
}
