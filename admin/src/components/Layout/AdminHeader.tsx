/**
 * /admin/src/components/Layout/AdminHeader.tsx
 * Top bar: sidebar toggle, brand, save status, toast and publish action.
 *
 * Dependencies: ../UI/Button, ../../hooks/useAutoSave, ../../copy
 */

import Button from '../UI/Button'
import type { SaveStatus } from '../../hooks/useAutoSave'
import { t } from '../../copy'

const STATUS_LABELS: Record<SaveStatus, string> = {
  idle: '',
  saving: t('statusSaving'),
  saved: t('statusSaved'),
  error: t('statusError'),
}

interface AdminHeaderProps {
  sidebarOpen: boolean
  onToggleSidebar: () => void
  saveStatus: SaveStatus
  toast: string | null
  canPublish: boolean
  onPublish: () => void
}

export default function AdminHeader({
  sidebarOpen,
  onToggleSidebar,
  saveStatus,
  toast,
  canPublish,
  onPublish,
}: AdminHeaderProps) {
  return (
    <header className="admin-header">
      <div className="admin-header__left">
        <button
          type="button"
          className="admin-header__menu-btn"
          onClick={onToggleSidebar}
          aria-label={t('toggleSidebar')}
          aria-expanded={sidebarOpen}
        >
          ☰
        </button>
        <span className="admin-header__brand">
          {t('brand')} <span className="admin-header__sep">/</span> {t('brandArea')}
        </span>
      </div>

      <div className="admin-header__right">
        {saveStatus !== 'idle' && (
          <span className={`admin-header__status admin-header__status--${saveStatus}`}>
            {STATUS_LABELS[saveStatus]}
          </span>
        )}
        {toast && <span className="admin-header__toast">{toast}</span>}
        <Button size="sm" disabled={!canPublish} onClick={onPublish}>
          {t('publish')}
        </Button>
      </div>
    </header>
  )
}
