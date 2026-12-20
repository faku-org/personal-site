/**
 * /admin/src/types/index.ts
 * Shared frontend types — mirrors /server/src/shared/types.ts.
 */

interface DraftFields {
  name: string
  title: string
  content: string
  author: string
  description: string
  tags: string[]
  cover?: string
  series?: string
  seoTitle?: string
  seoDescription?: string
}

export interface Draft extends DraftFields {
  id: string
  status: 'draft' | 'published'
  createdAt: string
  updatedAt: string
}

export type CreateDraftDTO = Pick<DraftFields, 'name'> &
  Partial<Pick<DraftFields, 'title' | 'content'>>

export type UpdateDraftDTO = Partial<DraftFields>

export interface ApiResponse<T> {
  data: T
  error?: string
}
