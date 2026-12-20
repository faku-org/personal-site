import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { siteConfig } from '../config'
import { useLocale } from '../i18n/useLocale'
import { BookIcon, MapIcon, TimelineIcon, WikiIcon } from '../space/icons'
import { s } from '../space/strings'
import { ICON_DEFAULT } from './iconSizes'
import './ui.css'

export type Place = 'space' | 'timeline' | 'blog' | 'wiki'

/**
 * The bar every route shares: the name on the left, the places and the language on the right. Text and
 * icons over the sky, no fills; the current place is marked with aria-current (full ink).
 */
export default function TopBar({
  place,
  onHome,
  children,
}: {
  place: Place
  onHome?: () => void
  /** Extra controls at the end (the scene settings on the map). */
  children?: ReactNode
}) {
  const { locale, toggleLocale, t } = useLocale()
  return (
    <header className="topbar">
      <Link to="/" className="topbar__brand" aria-label={t(s.home)} onClick={onHome}>
        {siteConfig.name}
      </Link>
      <nav className="topbar__nav" aria-label={t(s.siteNav)}>
        {place !== 'space' && (
          <Link to="/" className="btn btn--quiet glass">
            <MapIcon size={ICON_DEFAULT} />
            <span className="topbar__label">{t(s.map)}</span>
          </Link>
        )}
        <Link
          to="/timeline"
          className="btn btn--quiet glass"
          aria-current={place === 'timeline' ? 'page' : undefined}
        >
          <TimelineIcon size={ICON_DEFAULT} />
          <span className="topbar__label">{t(s.timeline)}</span>
        </Link>
        <Link
          to="/blog"
          className="btn btn--quiet glass"
          aria-current={place === 'blog' ? 'page' : undefined}
        >
          <BookIcon size={ICON_DEFAULT} />
          <span className="topbar__label">{t(s.blog)}</span>
        </Link>
        <Link
          to="/wiki"
          className="btn btn--quiet glass"
          aria-current={place === 'wiki' ? 'page' : undefined}
        >
          <WikiIcon size={ICON_DEFAULT} />
          <span className="topbar__label">{t(s.wiki)}</span>
        </Link>
        <button
          type="button"
          className="btn btn--quiet btn--icon glass"
          onClick={toggleLocale}
          aria-label={t(s.languageToggle)}
        >
          <span aria-hidden="true">{locale === 'es' ? 'EN' : 'ES'}</span>
        </button>
        {children}
      </nav>
    </header>
  )
}
