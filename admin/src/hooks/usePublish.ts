/**
 * /admin/src/hooks/usePublish.ts
 * Publish validation, confirmation modal state and toast feedback.
 *
 * Dependencies: react, ../copy, ../types
 */

import { useState } from 'react'
import { t } from '../copy'
import type { Draft } from '../types'

export function usePublish(
  frontmatter: Partial<Draft>,
  activeDraftId: string | null,
  publishDraft: (id: string) => Promise<{ slug: string }>,
) {
  const [modalOpen, setModalOpen] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [toast, setToast] = useState<string | null>(null)

  const openModal = () => {
    const nextErrors: string[] = []
    if (!frontmatter.title?.trim()) nextErrors.push(t('errTitleRequired'))
    if (!frontmatter.tags?.length) nextErrors.push(t('errTagRequired'))
    if (!frontmatter.description?.trim()) nextErrors.push(t('errDescriptionRequired'))
    setErrors(nextErrors)
    setModalOpen(true)
  }

  const confirm = async () => {
    if (!activeDraftId || errors.length > 0) return
    try {
      const result = await publishDraft(activeDraftId)
      setModalOpen(false)
      setToast(`${t('publishedToast')} ${result.slug}`)
      setTimeout(() => setToast(null), 5000)
    } catch (error) {
      setErrors([error instanceof Error ? error.message : t('publishFailed')])
    }
  }

  return { modalOpen, errors, toast, openModal, closeModal: () => setModalOpen(false), confirm }
}
