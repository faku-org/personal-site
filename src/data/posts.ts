import { getCollection, type CollectionEntry } from 'astro:content'

export type Post = CollectionEntry<'posts'>

/** `cover: ''` in frontmatter means "no cover". */
export function coverOf(post: Post): string | undefined {
  return post.data.cover ? post.data.cover : undefined
}

/** Newest first. */
export async function allPosts(): Promise<Post[]> {
  const posts = await getCollection('posts')
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime())
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function readingMinutes(body: string | undefined): number {
  const words = (body ?? '').trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

/** Rendered post HTML without its leading `<h1>` (the reading page already has the title). */
export function stripLeadingH1(html: string): string {
  return html.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/, '')
}
