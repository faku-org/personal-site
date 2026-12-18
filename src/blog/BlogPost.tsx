/**
 * /src/blog/BlogPost.tsx
 * Individual blog post page: one reading column over the calm sky, markdown body, prev / next.
 *
 * Dependencies: react-router-dom, marked, ../blog/blogLoader
 */

import { useMemo } from 'react'
import { useParams, Link } from 'react-router-dom'
import { marked } from 'marked'
import { getAllPosts, getPostBySlug } from './blogLoader'
import { SITE_NAME } from '../seo/site'
import { useHead } from '../seo/useHead'
import { ui } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { ArrowLeftIcon, ArrowRightIcon } from '../space/icons'
import './blog.css'

// Configure marked for GitHub-flavored Markdown
marked.use({ gfm: true, breaks: true })

/* ─── Helpers ─── */

function formatDate(iso: string, locale: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString(locale === 'es' ? 'es-UY' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

/* ─── Component ─── */

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>()
  const { locale, t } = useLocale()
  const post = slug ? getPostBySlug(slug) : undefined
  const posts = getAllPosts()

  // Find prev/next posts (chronological order, posts are sorted date desc)
  const { prev, next } = useMemo(() => {
    if (!post) return { prev: undefined, next: undefined }
    const idx = posts.findIndex((p) => p.slug === post.slug)
    return {
      next: idx > 0 ? posts[idx - 1] : undefined, // newer post
      prev: idx < posts.length - 1 ? posts[idx + 1] : undefined, // older post
    }
  }, [post, posts])

  // Render markdown to HTML
  const htmlContent = useMemo(() => {
    if (!post) return ''
    return marked.parse(post.content) as string
  }, [post])

  // Prerendered at build time (vite-plugins/seo.ts); this keeps the head right
  // when the reader navigates here inside the SPA.
  useHead(
    post
      ? {
          title: post.seoTitle ?? post.title,
          description: post.seoDescription ?? post.description,
          path: `/blog/${post.slug}`,
          type: 'article',
          image: post.cover || undefined,
        }
      : {
          title: `Post not found — ${SITE_NAME}`,
          description: 'This post does not exist.',
          path: `/blog/${slug ?? ''}`,
          noindex: true,
        },
  )

  /* ─── 404 State ─── */
  if (!post) {
    return (
      <section className="post post--404">
        <Link to="/blog" className="btn btn--quiet glass post__back">
          <ArrowLeftIcon size={16} />
          <span>{t(ui.blogBack)}</span>
        </Link>
        <h1 className="post__title">404</h1>
        <p className="post__lede">{t(ui.blog404)}</p>
        <Link to="/blog" className="btn glass">
          <span>{t(ui.blogBrowse)}</span>
          <ArrowRightIcon size={16} />
        </Link>
      </section>
    )
  }

  return (
    <article className="post">
      <Link to="/blog" className="btn btn--quiet glass post__back">
        <ArrowLeftIcon size={16} />
        <span>{t(ui.blogBack)}</span>
      </Link>

      <header className="post__head">
        <p className="post__meta tabular">
          <span>{post.author}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
          <span aria-hidden="true">·</span>
          <span>{post.readingTime}</span>
        </p>
        <h1 className="post__title">{post.title}</h1>
        {post.description && <p className="post__lede">{post.description}</p>}
        <div className="post__tags">
          {post.tags.map((tag) => (
            <span key={tag} className="tag">
              {tag}
            </span>
          ))}
          {post.series && <span className="post__series">{t(ui.blogSeries)(post.series)}</span>}
        </div>
      </header>

      {post.cover && <img className="post__cover" src={post.cover} alt="" />}

      {/* Content is author-controlled (stored in repo), safe for dangerouslySetInnerHTML */}
      <div className="prose" dangerouslySetInnerHTML={{ __html: htmlContent }} />

      <nav className="post__nav" aria-label={t(ui.blogPostNav)}>
        {prev ? (
          <Link to={`/blog/${prev.slug}`} className="post__nav-link glass">
            <span className="post__nav-dir">
              <ArrowLeftIcon size={16} />
              {t(ui.blogPrev)}
            </span>
            <span className="post__nav-title">{prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={`/blog/${next.slug}`} className="post__nav-link post__nav-link--next glass">
            <span className="post__nav-dir">
              {t(ui.blogNext)}
              <ArrowRightIcon size={16} />
            </span>
            <span className="post__nav-title">{next.title}</span>
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </article>
  )
}
