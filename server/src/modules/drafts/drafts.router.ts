/**
 * /server/src/modules/drafts/drafts.router.ts
 * Elysia plugin exposing draft CRUD and tag endpoints.
 * Receives DraftsService via factory function (dependency injection).
 *
 * Dependencies: elysia, ../drafts/drafts.service, ../../shared/types
 */

import { Elysia, t } from 'elysia'
import type { DraftsService } from './drafts.service'
import type { ApiResponse, CreateDraftDTO, Draft, UpdateDraftDTO } from '../../shared/types'

const updateDraftSchema = t.Partial(
  t.Object({
    name: t.String(),
    title: t.String(),
    content: t.String(),
    author: t.String(),
    tags: t.Array(t.String()),
    description: t.String(),
    cover: t.String(),
    series: t.String(),
    seoTitle: t.String(),
    seoDescription: t.String(),
  }),
)

const createDraftSchema = t.Object({
  name: t.String(),
  title: t.Optional(t.String()),
  content: t.Optional(t.String()),
})

const addTagSchema = t.Object({ tag: t.String() })

interface StatusSet {
  status?: number | string
}

interface Ctx {
  set: StatusSet
}

interface IdCtx extends Ctx {
  params: { id: string }
}

const reason = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

function fail(set: StatusSet, status: number, e: unknown, fallback: string) {
  set.status = status
  return { data: null, error: reason(e, fallback) }
}

function listDrafts(service: DraftsService, { set }: Ctx): ApiResponse<Draft[]> {
  try {
    return { data: service.listDrafts() }
  } catch (e) {
    set.status = 500
    return { data: [], error: reason(e, 'Internal error') }
  }
}

function getDraft(service: DraftsService, { params, set }: IdCtx): ApiResponse<Draft | null> {
  try {
    return { data: service.getDraft(params.id) }
  } catch (e) {
    return fail(set, 404, e, 'Not found')
  }
}

function createDraft(
  service: DraftsService,
  { body, set }: Ctx & { body: CreateDraftDTO },
): ApiResponse<Draft | null> {
  try {
    const draft = service.createDraft(body)
    set.status = 201
    return { data: draft }
  } catch (e) {
    return fail(set, 400, e, 'Bad request')
  }
}

function updateDraft(
  service: DraftsService,
  { params, body, set }: IdCtx & { body: UpdateDraftDTO },
): ApiResponse<Draft | null> {
  try {
    return { data: service.updateDraft(params.id, body) }
  } catch (e) {
    return fail(set, 404, e, 'Not found')
  }
}

function deleteDraft(service: DraftsService, { params, set }: IdCtx): ApiResponse<null> {
  try {
    service.deleteDraft(params.id)
    return { data: null }
  } catch (e) {
    return fail(set, 404, e, 'Not found')
  }
}

function autoSaveDraft(
  service: DraftsService,
  { params, body, set }: IdCtx & { body: UpdateDraftDTO },
): ApiResponse<Draft | null> {
  try {
    return { data: service.autoSaveDraft(params.id, body) }
  } catch (e) {
    return fail(set, 404, e, 'Not found')
  }
}

function listTags(service: DraftsService, { set }: Ctx): ApiResponse<string[]> {
  try {
    return { data: service.listTags() }
  } catch (e) {
    set.status = 500
    return { data: [], error: reason(e, 'Internal error') }
  }
}

function addTag(
  service: DraftsService,
  { body, set }: Ctx & { body: { tag: string } },
): ApiResponse<null> {
  try {
    service.addTag(body.tag)
    set.status = 201
    return { data: null }
  } catch (e) {
    return fail(set, 400, e, 'Bad request')
  }
}

export function createDraftsRouter(service: DraftsService) {
  return new Elysia({ prefix: '/api' })
    .get('/drafts', (ctx) => listDrafts(service, ctx))
    .get('/drafts/:id', (ctx) => getDraft(service, ctx))
    .post('/drafts', (ctx) => createDraft(service, ctx), { body: createDraftSchema })
    .patch('/drafts/:id', (ctx) => updateDraft(service, ctx), { body: updateDraftSchema })
    .delete('/drafts/:id', (ctx) => deleteDraft(service, ctx))
    .patch('/drafts/:id/autosave', (ctx) => autoSaveDraft(service, ctx), {
      body: updateDraftSchema,
    })
    .get('/tags', (ctx) => listTags(service, ctx))
    .post('/tags', (ctx) => addTag(service, ctx), { body: addTagSchema })
}
