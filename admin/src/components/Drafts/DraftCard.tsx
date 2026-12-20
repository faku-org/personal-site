/**
 * /admin/src/components/Drafts/DraftCard.tsx
 * Draft item: a select button (name, status, relative time) and a sibling delete button.
 *
 * Dependencies: react
 */

import { t } from '../../copy'
import './DraftCard.css'

interface DraftCardProps {
  name: string
  status: 'draft' | 'published'
  updatedAt: string
  active: boolean
  onClick: () => void
  onDelete: () => void
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return new Date(iso).toLocaleDateString()
}

export default function DraftCard({
  name,
  status,
  updatedAt,
  active,
  onClick,
  onDelete,
}: DraftCardProps) {
  return (
    <div className={`draft-card ${active ? 'draft-card--active' : ''}`}>
      <button
        type="button"
        className="draft-card__select"
        onClick={onClick}
        aria-current={active ? 'true' : undefined}
      >
        <span className="draft-card__info">
          <span className="draft-card__name">{name}</span>
          <span className={`draft-card__badge draft-card__badge--${status}`}>{status}</span>
        </span>
        <span className="draft-card__time">{relativeTime(updatedAt)}</span>
      </button>
      <button
        type="button"
        className="draft-card__delete"
        onClick={onDelete}
        aria-label={`${t('deleteDraft')}: ${name}`}
      >
        ×
      </button>
    </div>
  )
}
