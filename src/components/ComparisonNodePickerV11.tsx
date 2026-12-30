import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { comparisonNodeValueV11 } from '../data/teachingPresentationV11'
import type { OutlineChapterV11 } from '../types/v11'

interface Props {
  outlineId: string
  chapters: readonly OutlineChapterV11[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}
/** The comparison-only tree uses the existing framed Popover style, outside parent overflow. */
export function ComparisonNodePickerV11({ outlineId, chapters, value, onChange, disabled = false }: Props) {
  const id = useId(), root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLUListElement>(null), items = useRef(new Map<string, HTMLLIElement>())
  const [open, setOpen] = useState(false), [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [active, setActive] = useState(''), [position, setPosition] = useState<CSSProperties | null>(null)
  const key = useCallback((kind: 'chapter' | 'unit', nodeId: string) => comparisonNodeValueV11(outlineId, kind, nodeId), [outlineId])
  const nodes = useMemo(() => chapters.flatMap((c) => [{ value: key('chapter', c.id), name: c.name, chapterId: c.id },
    ...c.units.map((u) => ({ value: key('unit', u.id), name: u.name, chapterId: c.id }))]), [chapters, key])
  const selected = nodes.find((n) => n.value === value)
  const visible = useMemo(() => ['', ...chapters.flatMap((c) => [key('chapter', c.id), ...(expanded.has(c.id) ? c.units.map((u) => key('unit', u.id)) : [])])], [chapters, expanded, key])
  const close = (restoreFocus: boolean) => { setOpen(false); if (restoreFocus) trigger.current?.focus() }
  const choose = (next: string) => { onChange(next); close(true) }
  const focus = (next: string) => { setActive(next); items.current.get(next)?.focus() }
  const toggle = (chapterId: string) => {
    setExpanded((previous) => { const next = new Set(previous); if (next.has(chapterId)) next.delete(chapterId); else next.add(chapterId); return next })
    focus(key('chapter', chapterId))
  }
  const show = () => {
    if (disabled) return
    const parent = chapters.find((c) => c.units.some((u) => key('unit', u.id) === value))
    setExpanded(new Set(parent ? [parent.id] : [])); setActive(selected ? value : ''); setPosition(null); setOpen(true)
  }
  useEffect(() => {
    if (!open) return
    const reposition = () => {
      const rect = trigger.current?.getBoundingClientRect(), panel = popup.current
      if (!rect || !panel) return
      const viewport = window.visualViewport, leftEdge = (viewport?.offsetLeft ?? 0) + 12, topEdge = (viewport?.offsetTop ?? 0) + 12
      const rightEdge = leftEdge + (viewport?.width ?? window.innerWidth) - 24
      const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight) - 24
      const width = Math.min(Math.max(rect.width, 260), rightEdge - leftEdge)
      const below = Math.max(0, bottomEdge - rect.bottom - 6), above = Math.max(0, rect.top - topEdge - 6)
      const down = below >= Math.min(320, panel.scrollHeight) || below >= above
      const maxHeight = Math.min(320, down ? below : above)
      const height = Math.min(panel.scrollHeight, maxHeight)
      const next = { position: 'fixed' as const, right: 'auto', bottom: 'auto', width, maxHeight,
        left: Math.max(leftEdge, Math.min(rect.left, rightEdge - width)), top: down ? rect.bottom + 6 : Math.max(topEdge, rect.top - height - 6) }
      setPosition((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setOpen(false)
    }
    const focusOutside = (event: FocusEvent) => {
      if (!root.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setOpen(false)
    }
    reposition()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(reposition)
    if (trigger.current) observer?.observe(trigger.current)
    if (popup.current) observer?.observe(popup.current)
    document.addEventListener('pointerdown', outside); document.addEventListener('focusin', focusOutside)
    window.addEventListener('resize', reposition); window.addEventListener('scroll', reposition, true)
    window.visualViewport?.addEventListener('resize', reposition); window.visualViewport?.addEventListener('scroll', reposition)
    return () => {
      observer?.disconnect(); document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', focusOutside)
      window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true)
      window.visualViewport?.removeEventListener('resize', reposition); window.visualViewport?.removeEventListener('scroll', reposition)
    }
  }, [open])
  useEffect(() => {
    if (!open || !position) return
    const target = visible.includes(active) ? active : ''
    if (target !== active) setActive(target)
    items.current.get(target)?.focus()
  }, [open, active, visible, position])
  const keyboard = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === 'Tab') {
      const focusable = [...document.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')]
        .filter((element) => !popup.current?.contains(element) && element.getClientRects().length > 0)
      const index = focusable.indexOf(trigger.current!), next = focusable[index + (event.shiftKey ? -1 : 1)]
      if (next) { event.preventDefault(); close(false); next.focus() }
      else close(false)
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(event.key)) return
    event.preventDefault(); event.stopPropagation()
    const index = visible.indexOf(active), chapter = chapters.find((c) => key('chapter', c.id) === active)
    const parent = chapters.find((c) => c.units.some((u) => key('unit', u.id) === active))
    if (event.key === 'Escape') close(true)
    else if (event.key === 'Enter' || event.key === ' ') choose(active)
    else if (event.key === 'Home') focus('')
    else if (event.key === 'End') focus(visible.at(-1)!)
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') focus(visible[(index + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length])
    else if (event.key === 'ArrowRight' && chapter) {
      if (!expanded.has(chapter.id)) toggle(chapter.id)
      else if (chapter.units[0]) focus(key('unit', chapter.units[0].id))
    } else if (event.key === 'ArrowLeft') {
      if (chapter && expanded.has(chapter.id)) toggle(chapter.id)
      else if (parent) focus(key('chapter', parent.id))
    }
  }
  const itemRef = (value: string) => (element: HTMLLIElement | null) => {
    if (element) items.current.set(value, element); else items.current.delete(value)
  }
  return <div className="comparison-node-picker" ref={root}>
    <label htmlFor={id + '-trigger'}>單元或章節</label>
    <button ref={trigger} id={id + '-trigger'} type="button" className="comparison-node-trigger" disabled={disabled}
      aria-haspopup="tree" aria-expanded={open} aria-controls={open ? id + '-tree' : undefined}
      title={selected?.name ?? '全部授課章節'} onClick={() => open ? close(true) : show()}
      onKeyDown={(event) => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); show() } }}>
      <span>{selected?.name ?? '全部授課章節'}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && createPortal(<ul ref={popup} id={id + '-tree'} role="tree" aria-label="單元或章節"
      className="timetable-switcher-popover comparison-node-popover" style={position ?? { visibility: 'hidden', position: 'fixed' }} onKeyDown={keyboard}>
      <li ref={itemRef('')} role="treeitem" aria-selected={!selected} aria-label="全部授課章節" tabIndex={active === '' ? 0 : -1}
        onFocus={() => setActive('')} onClick={() => choose('')}>全部授課章節</li>
      {chapters.map((chapter) => <li key={chapter.id} ref={itemRef(key('chapter', chapter.id))} role="treeitem"
        aria-label={chapter.name} aria-selected={value === key('chapter', chapter.id)} aria-expanded={expanded.has(chapter.id)}
        tabIndex={active === key('chapter', chapter.id) ? 0 : -1} onFocus={(event) => { if (event.target === event.currentTarget) setActive(key('chapter', chapter.id)) }}>
        <div className="comparison-tree-row">
          <button type="button" tabIndex={-1} className="comparison-tree-toggle" aria-label={'展開／收合 ' + chapter.name}
            aria-expanded={expanded.has(chapter.id)} onClick={(event) => { event.stopPropagation(); toggle(chapter.id) }}>
            {expanded.has(chapter.id) ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
          </button>
          <button type="button" tabIndex={-1} className="comparison-tree-name" onClick={() => choose(key('chapter', chapter.id))}>{chapter.name}</button>
        </div>
        {expanded.has(chapter.id) && <ul role="group">{chapter.units.map((unit) => <li key={unit.id} ref={itemRef(key('unit', unit.id))}
          role="treeitem" aria-label={unit.name} aria-selected={value === key('unit', unit.id)} tabIndex={active === key('unit', unit.id) ? 0 : -1}
          onFocus={(event) => { event.stopPropagation(); setActive(key('unit', unit.id)) }} onClick={() => choose(key('unit', unit.id))}>{unit.name}</li>)}</ul>}
      </li>)}
    </ul>, document.body)}
  </div>
}
