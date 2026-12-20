/**
 * /admin/src/components/PublishModal.tsx
 * Publish confirmation: validation errors or a frontmatter summary before publishing.
 *
 * Dependencies: react, ./UI/Modal, ./UI/Button, ../copy
 */

import Modal from './UI/Modal'
import Button from './UI/Button'
import { t } from '../copy'

interface PublishModalProps {
  open: boolean
  errors: string[]
  title?: string
  tags?: string[]
  readingTime: number
  onClose: () => void
  onConfirm: () => void
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

export default function PublishModal({
  open,
  errors,
  title,
  tags,
  readingTime,
  onClose,
  onConfirm,
}: PublishModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={t('publishTitle')}>
      {errors.length > 0 ? (
        <div className="admin-publish__errors">
          <p className="admin-publish__error-title">{t('cannotPublish')}</p>
          <ul>
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="admin-publish__preview">
          <p>
            <strong>{t('fieldTitle')}</strong> {title}
          </p>
          <p>
            <strong>{t('fieldSlug')}</strong> {slugify(title ?? '') || '—'}
          </p>
          <p>
            <strong>{t('fieldTags')}</strong> {tags?.join(', ') || '—'}
          </p>
          <p>
            <strong>{t('fieldReadingTime')}</strong> {readingTime} {t('minutesShort')}
          </p>
        </div>
      )}
      <div className="admin-publish__actions">
        <Button variant="ghost" onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button disabled={errors.length > 0} onClick={onConfirm}>
          {t('publishConfirm')}
        </Button>
      </div>
    </Modal>
  )
}
