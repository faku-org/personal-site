import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

// Posts are written in `posts/` (the admin publishes `.md` there). Same frontmatter as before;
// `lang` and `reflective` are optional additions.
const posts = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './posts',
    // Same slug rule as the old loader: file name, lower case, spaces to dashes.
    generateId: ({ entry }) =>
      entry.split(/[\\/]/).pop()!.replace(/\.md$/, '').toLowerCase().replace(/\s+/g, '-'),
  }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    author: z.string(),
    tags: z.union([z.array(z.string()), z.string().transform((t) => [t])]),
    description: z.string().optional().default(''),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
    cover: z.string().optional(),
    series: z.string().optional(),
    /** Language the post is written in. Default English (the posts so far). */
    lang: z.enum(['es', 'en']).optional().default('en'),
    /** Reflective pieces opt into Averia Serif Libre for the reading view. */
    reflective: z.boolean().optional().default(false),
  }),
})

export const collections = { posts }
