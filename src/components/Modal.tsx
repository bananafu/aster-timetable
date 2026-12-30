import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

export function Modal({ title, subtitle, children, onClose, trapFocus = false, className = '' }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; trapFocus?: boolean; className?: string }) {
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialogRef.current?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)')?.focus()
    const closeOnEscape = (event: KeyboardEvent) => {
      if (trapFocus && event.key === 'Tab' && document.querySelectorAll('[role="dialog"]')[document.querySelectorAll('[role="dialog"]').length - 1] === dialogRef.current) {
        const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]') ?? [])]
          .filter((element) => element.getClientRects().length > 0)
        const first = focusable[0], last = focusable.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
      if (event.key === 'Escape' && document.querySelectorAll('[role="dialog"]')[document.querySelectorAll('[role="dialog"]').length - 1] === dialogRef.current) {
        event.stopImmediatePropagation(); closeRef.current()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => { window.removeEventListener('keydown', closeOnEscape); if (previousFocus?.isConnected) previousFocus.focus() }
  }, [trapFocus])
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section ref={dialogRef} className={className ? `modal ${className}` : 'modal'} role="dialog" aria-modal="true" aria-label={title}>
        <header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="icon-button" aria-label="關閉對話框" onClick={onClose}><X size={20} /></button></header>
        {children}
      </section>
    </div>
  )
}
