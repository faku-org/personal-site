/**
 * /admin/src/components/Layout/AdminContent.tsx
 * Three-column workspace: draft sidebar, editor area and metadata panel.
 *
 * Dependencies: runeicons-react, ../Drafts/DraftList, ../Editor/MarkdownEditor,
 *   ../Frontmatter/FrontmatterForm, ../../hooks/useDrafts, ../../hooks/useEditor, ../../copy
 */

import { FilePenLine } from 'runeicons-react'
import DraftList from '../Drafts/DraftList'
import MarkdownEditor from '../Editor/MarkdownEditor'
import FrontmatterForm from '../Frontmatter/FrontmatterForm'
import type { DraftsState } from '../../hooks/useDrafts'
import type { EditorState } from '../../hooks/useEditor'
import { t } from '../../copy'

interface AdminContentProps {
  sidebarOpen: boolean
  onCloseSidebar: () => void
  drafts: DraftsState
  editor: EditorState
  onSelect: (id: string) => void
  onCreate: (name: string) => void
  onDelete: (id: string) => void
  onSave: () => void
}

export default function AdminContent({
  sidebarOpen,
  onCloseSidebar,
  drafts,
  editor,
  onSelect,
  onCreate,
  onDelete,
  onSave,
}: AdminContentProps) {
  return (
    <div className="admin-content">
      <div className={`admin-sidebar ${sidebarOpen ? 'admin-sidebar--open' : ''}`}>
        <DraftList
          drafts={drafts.drafts}
          activeDraftId={drafts.activeDraftId}
          onSelect={onSelect}
          onCreate={onCreate}
          onDelete={onDelete}
        />
      </div>

      {sidebarOpen && (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          onClick={onCloseSidebar}
          aria-label={t('closeSidebar')}
        />
      )}

      <main className="admin-editor">
        {drafts.activeDraftId ? (
          <MarkdownEditor
            content={editor.content}
            onContentChange={editor.setContent}
            onSave={onSave}
          />
        ) : (
          <div className="admin-editor__empty">
            <div className="admin-editor__empty-card">
              <span className="admin-editor__empty-icon" aria-hidden="true">
                <FilePenLine size={28} />
              </span>
              <p className="admin-editor__empty-text">{t('emptyEditor')}</p>
            </div>
          </div>
        )}
      </main>

      <aside className="admin-frontmatter">
        <div className="admin-frontmatter__header">
          <span className="admin-frontmatter__title">{t('metadata')}</span>
        </div>
        {drafts.activeDraftId ? (
          <FrontmatterForm frontmatter={editor.frontmatter} onUpdate={editor.updateFrontmatter} />
        ) : (
          <div className="admin-frontmatter__empty">
            <p>{t('emptyMetadata')}</p>
          </div>
        )}
      </aside>
    </div>
  )
}
