// llms-full.txt: the whole site as one plain-text document for language models (llmstxt.org).
import type { APIRoute } from 'astro'
import { buildLlmsFull } from '../seo/llms.ts'
import { allPosts } from '../data/posts.ts'

export const GET: APIRoute = async () => {
  const posts = await allPosts()
  return new Response(
    buildLlmsFull(posts.map((p) => ({ id: p.id, ...p.data, body: p.body ?? '' }))),
    {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    },
  )
}
