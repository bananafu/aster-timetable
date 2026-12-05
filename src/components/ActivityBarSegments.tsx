import type { ActivityBarSegment } from '../lib/activityWeek'

export function ActivityBarSegments({ segments, onActivityClick }: {
  segments: readonly (ActivityBarSegment | null)[]
  onActivityClick?: (eventId: string) => void
}) {
  if (!segments.length) return null
  return <div className="activity-bar-tracks">
    {segments.map((segment, index) => segment
      ? <button type="button" key={segment.event.id} className={`activity-bar-segment ${segment.continuesBefore ? 'continues-before' : ''} ${segment.continuesAfter ? 'continues-after' : ''}`}
        aria-label={`編輯活動 ${segment.event.title}${segment.continuesBefore ? '，承接前日' : ''}${segment.continuesAfter ? '，延續至後日' : ''}`}
        onClick={() => onActivityClick?.(segment.event.id)} disabled={!onActivityClick}>
        <span>{segment.continuesBefore ? '‹ ' : ''}{segment.event.title}{segment.continuesAfter ? ' ›' : ''}</span>
      </button>
      : <span key={index} className="activity-bar-placeholder" aria-hidden="true" />)}
  </div>
}
