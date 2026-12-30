import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

export function TeachingUnitAccordionV11({ name, plannedLessons, actualLessons, initiallyOpen, children }: {
  name: string; plannedLessons: number | undefined; actualLessons: string; initiallyOpen: boolean; children: ReactNode
}) {
  const [expanded, setExpanded] = useState(initiallyOpen)
  const contentId = useId()
  return <section className="teaching-unit-accordion">
    <h3><button type="button" aria-expanded={expanded} aria-controls={contentId} onClick={() => setExpanded((open) => !open)}>
      <ChevronDown size={18} aria-hidden="true" className={expanded ? 'expanded' : ''} />
      <span className="teaching-unit-title">{name}</span>
      <span className="teaching-unit-summary">預計 {plannedLessons ?? '未設定'} 節 · 實際 {actualLessons} 節</span>
    </button></h3>
    <div id={contentId} hidden={!expanded} className="teaching-unit-content">{expanded && children}</div>
  </section>
}
