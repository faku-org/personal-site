/**
 * /admin/src/components/Drafts/DraftList.tsx
 * Sidebar list of all drafts with create/delete modals.
 *
 * Dependencies: react, ./DraftCard, ../UI/Modal, ../UI/Button, ../UI/Input, ../../types
 */

import { useState } from 'react'
import DraftCard from './DraftCard'
import Modal from '../UI/Modal'
import Button from '../UI/Button'
import Input from '../UI/Input'
import type { Draft } from '../../types'
import { t } from '../../copy'
import './DraftList.css'

interface DraftListProps {
  drafts: Draft[]
  activeDraftId: string | null
  onSelect: (id: string) => void
  onCreate: (name: string) => void
  onDelete: (id: string) => void
}

interface CreateDraftModalProps {
  open: boolean
  onClose: () => void
  onCreate: (name: string) => void
}

function CreateDraftModal({ open, onClose, onCreate }: CreateDraftModalProps) {
  const [newName, setNewName] = useState('')

  const handleCreate = () => {
    if (!newName.trim()) return
    onCreate(newName.trim())
    setNewName('')
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={t('newDraftTitle')}>
      <Input
        label={t('draftName')}
        value={newName}
        onChange={(e) => setNewName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleCreate()
        }}
        placeholder={t('draftNamePlaceholder')}
        data-autofocus
      />
      <div className="draft-list__modal-actions">
        <Button variant="ghost" onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button onClick={handleCreate}>{t('create')}</Button>
      </div>
    </Modal>
  )
}

interface DeleteDraftModalProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
}

function DeleteDraftModal({ open, onClose, onConfirm }: DeleteDraftModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={t('deleteDraftTitle')}>
      <p className="draft-list__confirm-text">{t('deleteConfirm')}</p>
      <div className="draft-list__modal-actions">
        <Button variant="ghost" onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {t('delete')}
        </Button>
      </div>
    </Modal>
  )
}

export default function DraftList({
  drafts,
  activeDraftId,
  onSelect,
  onCreate,
  onDelete,
}: DraftListProps) {
  const [showCreate, setShowCreate] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const handleDelete = () => {
    if (deleteId) {
      onDelete(deleteId)
      setDeleteId(null)
    }
  }

  return (
    <aside className="draft-list">
      <div className="draft-list__header">
        <h2 className="draft-list__title">{t('drafts')}</h2>
        <Button size="sm" onClick={() => setShowCreate(true)}>
          {t('newDraftButton')}
        </Button>
      </div>

      <div className="draft-list__items">
        {drafts.map((d) => (
          <DraftCard
            key={d.id}
            name={d.name}
            status={d.status}
            updatedAt={d.updatedAt}
            active={d.id === activeDraftId}
            onClick={() => onSelect(d.id)}
            onDelete={() => setDeleteId(d.id)}
          />
        ))}
        {drafts.length === 0 && <p className="draft-list__empty">{t('noDrafts')}</p>}
      </div>

      <CreateDraftModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreate={onCreate}
      />
      <DeleteDraftModal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
      />
    </aside>
  )
}
