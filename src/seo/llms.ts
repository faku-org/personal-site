import { background, orgs, projects, siteConfig, socialLinks } from '../config.ts'
import { roadmap } from '../data/roadmap.ts'
import { localePath, projectById, stopForProject, stopPath, stops } from '../data/stops.ts'
import { DEFAULT_DESCRIPTION, SITE_NAME, SITE_URL, pageUrl } from './site.ts'

export interface LlmsPost {
  id: string
  title: string
  date: Date
  body: string
}

/** English, like main's: bio, orgs, every project with story and milestones, the roadmap, every post. */
export function buildLlmsFull(posts: readonly LlmsPost[]): string {
  const byStart = [...projects].sort((a, b) => a.started.localeCompare(b.started))
  const out: string[] = [
    `# ${SITE_NAME} — full content`,
    '',
    `> ${DEFAULT_DESCRIPTION.en}`,
    '',
    `Source: ${SITE_URL}/ — generated at build time from the site's own content. Summary version: ${SITE_URL}/llms.txt`,
    '',
    'The site is a journey through space, one stop per page (Spanish at the root, English under /en/):',
    '',
    ...stops.map((s) => `- ${s.body.en} — ${s.title.en}: ${pageUrl(stopPath(s.id, 'en'))}`),
    '',
    `## ${background.heading.en}`,
    '',
    ...background.paragraphs.en.flatMap((p) => [p, '']),
    '## Contact',
    '',
    `- Email: ${siteConfig.email}`,
    ...socialLinks.map((s) => `- ${s.label}: ${s.url}`),
    '',
    '## Orgs',
    '',
    ...orgs.map((o) => `- **${o.name}** (${o.url}): ${o.purpose.en}`),
    '',
    '## Projects',
    '',
  ]

  for (const p of byStart) {
    const stop = stopForProject(p.id)
    out.push(`### ${p.title}`, '')
    out.push(`- URL: ${p.url}`)
    if (stop) out.push(`- On the site: ${pageUrl(stopPath(stop.id, 'en'))}#${p.id}`)
    out.push(`- Started: ${p.started}`)
    out.push(`- Status: ${p.status}`)
    out.push(`- Role: ${p.role.en}`)
    out.push(`- Stack: ${p.stack.join(', ')}`)
    out.push(`- Tags: ${p.tags.join(', ')}`, '')
    out.push(p.description.en, '')
    out.push(...p.story.en.flatMap((para) => [para, '']))
    if (p.milestones.length > 0) {
      out.push('Milestones:', '')
      out.push(...p.milestones.map((m) => `- ${m.when} — ${m.title.en}: ${m.detail.en}`), '')
    }
  }

  out.push('## Roadmap', '', 'No dates: every item is being prepared or built.', '')
  for (const entry of roadmap) {
    out.push(`### ${projectById(entry.project).title}`, '')
    out.push(`URL: ${pageUrl(localePath('en', 'roadmap', entry.project))}`, '')
    out.push(entry.summary.en, '')
    out.push(...entry.items.map((i) => `- ${i.title.en} (${i.status}): ${i.detail.en}`), '')
  }

  if (posts.length > 0) {
    out.push('## Blog', '')
    for (const post of posts) {
      out.push(
        `### ${post.title}`,
        '',
        `URL: ${pageUrl(localePath('es', 'blog', post.id))}`,
        `Published: ${post.date.toISOString().slice(0, 10)}`,
        '',
        post.body.trim(),
        '',
      )
    }
  }

  return out.join('\n')
}
