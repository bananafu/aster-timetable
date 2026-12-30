import type { CSSProperties, ReactNode } from 'react'
import { subjectColorTokens } from '../lib/subjectColors'

export function SubjectColorBadge({ color, children }: { color: string; children: ReactNode }) {
  const tokens = subjectColorTokens(color)
  return <strong className="subject-color-badge" style={{ '--subject-label-text': tokens.foreground,
    '--subject-label-background': tokens.background, '--subject-label-dark-text': tokens.darkForeground,
    '--subject-label-dark-background': tokens.darkBackground } as CSSProperties}>{children}</strong>
}
