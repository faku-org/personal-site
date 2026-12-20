/**
 * /admin/src/App.tsx
 * Main CMS layout — header, workspace and publish modal.
 * Orchestrates all hooks and components.
 *
 * Dependencies: react, all hooks, all components
 */

import { useMemo } from 'react'
import AdminHeader from './components/Layout/AdminHeader'
import AdminContent from './components/Layout/AdminContent'
import PublishModal from './components/PublishModal'
import { useEditor } from './hooks/useEditor'
import { useDrafts } from './hooks/useDrafts'
import { useAutoSave } from './hooks/useAutoSave'
import { usePublish } from './hooks/usePublish'
import { useDraftActions } from './hooks/useDraftActions'
import './App.css'

export default function App() {
  const editor = useEditor()
  const drafts = useDrafts()
  const actions = useDraftActions(editor, drafts)
  const { getUpdateDTO } = editor
  const updateDTO = useMemo(() => getUpdateDTO(), [getUpdateDTO])
  const { saveStatus, triggerSave } = useAutoSave(drafts.activeDraftId, updateDTO, editor.isDirty)
  const publish = usePublish(editor.frontmatter, drafts.activeDraftId, drafts.publishDraft)

  return (
    <div className="admin-layout">
      <AdminHeader
        sidebarOpen={actions.sidebarOpen}
        onToggleSidebar={() => actions.setSidebarOpen(!actions.sidebarOpen)}
        saveStatus={saveStatus}
        toast={publish.toast}
        canPublish={!!drafts.activeDraftId}
        onPublish={publish.openModal}
      />

      <AdminContent
        sidebarOpen={actions.sidebarOpen}
        onCloseSidebar={() => actions.setSidebarOpen(false)}
        drafts={drafts}
        editor={editor}
        onSelect={actions.handleSelectDraft}
        onCreate={actions.handleCreateDraft}
        onDelete={actions.handleDeleteDraft}
        onSave={triggerSave}
      />

      {drafts.error && <div className="admin-error">{drafts.error}</div>}

      <PublishModal
        open={publish.modalOpen}
        errors={publish.errors}
        title={editor.frontmatter.title}
        tags={editor.frontmatter.tags}
        readingTime={editor.readingTime}
        onClose={publish.closeModal}
        onConfirm={publish.confirm}
      />
    </div>
  )
}
