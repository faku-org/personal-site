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
import { ICON_DEFAULT } from '../ui/iconSizes'
import './blog.css'

/* ─── Date Filter Options ─── */

const DATE_FILTERS = [
  { label: ui.blogDateAll, value: 'all' },
  { label: ui.blogDate30, value: '30d' },
  { label: ui.blogDate6m, value: '6m' },
  { label: ui.blogDate1y, value: '1y' },
] as const

type DateFilterValue = (typeof DATE_FILTERS)[number]['value']

interface BlogFilterState {
  search: string
  activeTags: Set<string>
  dateFilter: DateFilterValue
  seriesFilter: string
}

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

function matchesQuery(post: BlogPost, query: string): boolean {
  if (!query) return true
  const haystack = [post.title, post.description, ...post.tags].join(' ').toLowerCase()
  return haystack.includes(query)
}

function filterPosts(posts: BlogPost[], state: BlogFilterState): BlogPost[] {
  const query = state.search.toLowerCase()
  return posts.filter((post) => {
    if (!matchesQuery(post, query)) return false
    for (const tag of state.activeTags) {
      if (!post.tags.includes(tag)) return false
    }
    if (!isWithinDateRange(post.date, state.dateFilter)) return false
    if (state.seriesFilter && post.series !== state.seriesFilter) return false
    return true
  })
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

/* ─── Filters ─── */

function BlogFilters({
  state,
  onChange,
  onToggleTag,
  series,
  tags,
  resultCount,
}: {
  state: BlogFilterState
  onChange: (patch: Partial<BlogFilterState>) => void
  onToggleTag: (tag: string) => void
  series: string[]
  tags: string[]
  resultCount: number
}) {
  const { t } = useLocale()
  return (
    <div className="blog-filters">
      <label className="blog-search glass">
        <SearchIcon size={ICON_DEFAULT} />
        <input
          type="search"
          className="blog-search__input"
          placeholder={t(ui.blogSearch)}
          value={state.search}
          onChange={(e) => onChange({ search: e.target.value })}
          aria-label={t(ui.blogSearchLabel)}
        />
      </label>

      <select
        className="blog-select glass"
        value={state.dateFilter}
        onChange={(e) => onChange({ dateFilter: e.target.value as DateFilterValue })}
        aria-label={t(ui.blogDateLabel)}
      >
        {DATE_FILTERS.map((f) => (
          <option key={f.value} value={f.value}>
            {t(f.label)}
          </option>
        ))}
      </select>

      {series.length > 0 && (
        <select
          className="blog-select glass"
          value={state.seriesFilter}
          onChange={(e) => onChange({ seriesFilter: e.target.value })}
          aria-label={t(ui.blogSeriesLabel)}
        >
          <option value="">{t(ui.blogAllSeries)}</option>
          {series.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      )}

      <div className="blog-filters__tags" role="group" aria-label={t(ui.blogTagsLabel)}>
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="tag"
            onClick={() => onToggleTag(tag)}
            aria-pressed={state.activeTags.has(tag)}
          >
            {tag}
          </button>
        ))}
      </div>

      <p className="blog-filters__count tabular" role="status">
        {t(ui.blogResults)(resultCount)}
      </p>
    </div>
  )
}

/* ─── Posts ─── */

function BlogList({ posts }: { posts: BlogPost[] }) {
  const { locale } = useLocale()
  return (
    <ol className="blog-list glass">
      {posts.map((post) => (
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
          {post.cover && <img className="blog-row__cover" src={post.cover} alt="" loading="lazy" />}
        </li>
      ))}
    </ol>
  )
}

/* ─── Component ─── */

export default function BlogIndex() {
  useHead({ title: BLOG_TITLE, description: BLOG_DESCRIPTION, path: '/blog' })
  const { t } = useLocale()
  const posts = getAllPosts()
  const allTags = getAllTags()
  const [state, setState] = useState<BlogFilterState>({
    search: '',
    activeTags: new Set(),
    dateFilter: 'all',
    seriesFilter: '',
  })

  // All unique series names
  const allSeries = useMemo(() => {
    const set = new Set<string>()
    for (const p of posts) {
      if (p.series) set.add(p.series)
    }
    return Array.from(set).sort()
  }, [posts])

  const filtered = useMemo(() => filterPosts(posts, state), [posts, state])

  const update = (patch: Partial<BlogFilterState>) => setState((prev) => ({ ...prev, ...patch }))

  function toggleTag(tag: string) {
    setState((prev) => {
      const next = new Set(prev.activeTags)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return { ...prev, activeTags: next }
    })
  }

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

      <BlogFilters
        state={state}
        onChange={update}
        onToggleTag={toggleTag}
        series={allSeries}
        tags={allTags}
        resultCount={filtered.length}
      />

      {filtered.length === 0 ? (
        <p className="blog-empty">{t(ui.blogEmpty)}</p>
      ) : (
        <BlogList posts={filtered} />
      )}
    </section>
  )
}
