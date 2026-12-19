/**
 * /src/blog/BlogIndex.tsx
 * Blog listing page: filters on top (search, date, series, tags), then the posts as rows over the sky.
 *
 * Dependencies: react-router-dom, ../blog/blogLoader
 */

import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { getAllPosts, getAllTags } from './blogLoader'
import type { BlogPost } from './blogLoader'
import { BLOG_DESCRIPTION, BLOG_TITLE } from '../seo/site'
import { useHead } from '../seo/useHead'
import { ui } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { SearchIcon } from '../space/icons'
import './blog.css'

/* ─── Date Filter Options ─── */

const DATE_FILTERS = [
  { label: ui.blogDateAll, value: 'all' },
  { label: ui.blogDate30, value: '30d' },
  { label: ui.blogDate6m, value: '6m' },
  { label: ui.blogDate1y, value: '1y' },
] as const

type DateFilterValue = (typeof DATE_FILTERS)[number]['value']

function isWithinDateRange(postDate: string, filter: DateFilterValue): boolean {
  if (filter === 'all') return true
  const now = Date.now()
  const date = new Date(postDate).getTime()
  const ms: Record<string, number> = {
    '30d': 30 * 86_400_000,
    '6m': 182 * 86_400_000,
    '1y': 365 * 86_400_000,
  }
  return now - date <= ms[filter]
}

/* ─── Helpers ─── */

function formatDate(iso: string, locale: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString(locale === 'es' ? 'es-UY' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max).trimEnd() + '…'
}

/* ─── Component ─── */

export default function BlogIndex() {
  useHead({ title: BLOG_TITLE, description: BLOG_DESCRIPTION, path: '/blog' })
  const { locale, t } = useLocale()
  const posts = getAllPosts()
  const allTags = getAllTags()

  // All unique series names
  const allSeries = useMemo(() => {
    const set = new Set<string>()
    for (const p of posts) {
      if (p.series) set.add(p.series)
    }
    return Array.from(set).sort()
  }, [posts])

  const [search, setSearch] = useState('')
  const [activeTags, setActiveTags] = useState<Set<string>>(new Set())
  const [dateFilter, setDateFilter] = useState<DateFilterValue>('all')
  const [seriesFilter, setSeriesFilter] = useState('')

  /* ─── Toggle a tag ─── */
  function toggleTag(tag: string) {
    setActiveTags((prev) => {
      const next = new Set(prev)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return next
    })
  }

  /* ─── Filtered posts ─── */
  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return posts.filter((p: BlogPost) => {
      // Search: title, description, tags
      if (q) {
        const haystack = [p.title, p.description, ...p.tags].join(' ').toLowerCase()
        if (!haystack.includes(q)) return false
      }
      // Tag filter (AND logic)
      for (const tag of activeTags) {
        if (!p.tags.includes(tag)) return false
      }
      // Date filter
      if (!isWithinDateRange(p.date, dateFilter)) return false
      // Series filter
      if (seriesFilter && p.series !== seriesFilter) return false
      return true
    })
  }, [posts, search, activeTags, dateFilter, seriesFilter])

  if (posts.length === 0) {
    return (
      <section className="blog">
        <header className="blog__head">
          <h1 className="blog__title">Blog</h1>
        </header>
        <p className="blog-empty">{t(ui.blogNoPosts)}</p>
      </section>
    )
  }

  return (
    <section className="blog">
      <header className="blog__head">
        <h1 className="blog__title">Blog</h1>
        <p className="blog__subtitle">{t(ui.blogSubtitle)}</p>
      </header>

      {/* ─── Filters: above the content they filter ─── */}
      <div className="blog-filters">
        <label className="blog-search glass">
          <SearchIcon size={18} />
          <input
            type="search"
            className="blog-search__input"
            placeholder={t(ui.blogSearch)}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t(ui.blogSearchLabel)}
          />
        </label>

        <select
          className="blog-select glass"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value as DateFilterValue)}
          aria-label={t(ui.blogDateLabel)}
        >
          {DATE_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {t(f.label)}
            </option>
          ))}
        </select>

        {allSeries.length > 0 && (
          <select
            className="blog-select glass"
            value={seriesFilter}
            onChange={(e) => setSeriesFilter(e.target.value)}
            aria-label={t(ui.blogSeriesLabel)}
          >
            <option value="">{t(ui.blogAllSeries)}</option>
            {allSeries.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}

        <div className="blog-filters__tags" role="group" aria-label={t(ui.blogTagsLabel)}>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              className="tag"
              onClick={() => toggleTag(tag)}
              aria-pressed={activeTags.has(tag)}
            >
              {tag}
            </button>
          ))}
        </div>

        <p className="blog-filters__count tabular" role="status">
          {t(ui.blogResults)(filtered.length)}
        </p>
      </div>

      {/* ─── Posts ─── */}
      {filtered.length === 0 ? (
        <p className="blog-empty">{t(ui.blogEmpty)}</p>
      ) : (
        <ol className="blog-list glass">
          {filtered.map((post) => (
            <li key={post.slug}>
              <Link to={`/blog/${post.slug}`} className="blog-row glass">
                <span className="blog-row__meta tabular">
                  <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
                  <span aria-hidden="true">·</span>
                  <span>{post.readingTime}</span>
                </span>
                <span className="blog-row__title">{post.title}</span>
                <span className="blog-row__desc">{truncate(post.description, 160)}</span>
                {post.tags.length > 0 && (
                  <span className="blog-row__tags">
                    {post.tags.map((tag) => (
                      <span key={tag} className="tag">
                        {tag}
                      </span>
                    ))}
                  </span>
                )}
              </Link>
              {post.cover && (
                <img className="blog-row__cover" src={post.cover} alt="" loading="lazy" />
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
