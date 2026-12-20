/**
 * /admin/src/hooks/useDraftActions.ts
 * Sidebar state plus the draft lifecycle actions wired to the editor.
 *
 * Dependencies: react, ../api/client, ./useDrafts, ./useEditor
 */

import { useState, useEffect, useCallback } from 'react'
import { api } from '../api/client'
import type { DraftsState } from './useDrafts'
import type { EditorState } from './useEditor'

export function useDraftActions(editor: EditorState, drafts: DraftsState) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { loadDrafts } = drafts

  useEffect(() => {
    loadDrafts()
  }, [loadDrafts])

  useEffect(() => {
    if (!drafts.activeDraftId) return
    api.drafts
      .get(drafts.activeDraftId)
      .then((draft) => editor.loadDraft(draft))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts.activeDraftId])

  const handleCreateDraft = useCallback(
    async (name: string) => {
      try {
        await drafts.createDraft({ name })
      } catch {
        /* error state handled in useDrafts */
      }
    },
    [drafts],
  )

  const handleDeleteDraft = useCallback(
    async (id: string) => {
      await drafts.deleteDraft(id)
      if (drafts.activeDraftId === id) editor.resetEditor()
    },
    [drafts, editor],
  )

  const handleSelectDraft = useCallback(
    (id: string) => {
      drafts.selectDraft(id)
      setSidebarOpen(false)
    },
    [drafts],
  )

  return {
    sidebarOpen,
    setSidebarOpen,
    handleCreateDraft,
    handleDeleteDraft,
    handleSelectDraft,
  }
}
