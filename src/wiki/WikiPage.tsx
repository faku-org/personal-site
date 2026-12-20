import { useEffect, useRef } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import type { BodyId } from '@site/scene/api'
import { siteConfig } from '../config'
import { useLocale } from '../i18n/useLocale'
import { DEFAULT_DESCRIPTION, SITE_NAME } from '../seo/site'
import { useHead } from '../seo/useHead'
import { START_STOP, isStopId, resolveStop, stopById } from '../space/stops'
import TopBar from '../ui/TopBar'
import TopVeil from '../ui/TopVeil'
import { WikiFooter, WikiHead, WikiHero, WikiIndex, WikiLede } from './WikiChrome'
import WikiProgress from './WikiProgress'
import { StopBody } from './WikiSections'
import { w } from './wikiStrings'
import './wiki.css'
import './wiki-article.css'
import './wiki-entries.css'
import './wiki-outline.css'

/**
 * The text-first wiki of the whole portfolio: one stop per article, chosen from a left index
 * (desktop) or tabs (phone). Planet photos and the stop's own planet sitting on the horizon
 * behind the article. No canvas, no WebGPU, no scene chunk: this is also the light version.
 */
export default function WikiPage() {
  const params = useParams()
  const { t } = useLocale()
  const { hash } = useLocation()
  const raw = params.body ?? START_STOP
  const valid = isStopId(raw)
  const id: BodyId = valid ? (raw as BodyId) : START_STOP
  const stop = stopById[id]
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const target = hash === '#contact' ? document.getElementById('contact') : null
    if (target) {
      target.scrollIntoView()
      target.querySelector('h2')?.focus({ preventScroll: true })
    } else {
      window.scrollTo({ top: 0 })
      heading.current?.focus({ preventScroll: true })
    }
  }, [id, hash])

  // The wiki scrolls without a visible scrollbar (wheel, keys and touch unchanged): the outline on
  // the right shows where you are. Scoped to this route.
  useEffect(() => {
    const html = document.documentElement
    html.dataset.wiki = 'on'
    return () => {
      delete html.dataset.wiki
    }
  }, [])

  const description = stop.travel
    ? t(stop.travel)[0]!
    : `${t(stop.body)} · ${t(stop.title)} — ${t(siteConfig.tagline)}. ${t(DEFAULT_DESCRIPTION)}`

  useHead({
    title: `${t(stop.body)} — ${t(w.name)} — ${SITE_NAME}`,
    description,
    path: `/wiki/${id}`,
  })

  // A removed stop (/wiki/pulsar, the old Contact) lands on the Sun's article at its Contact section.
  if (!valid) {
    const moved = resolveStop(raw)
    return <Navigate to={`/wiki/${moved?.body ?? START_STOP}${moved ? '#contact' : ''}`} replace />
  }

  return (
    <div className="wiki" data-body={id}>
      <WikiHero id={id} />
      <TopVeil />
      <TopBar place="wiki" />
      <div className="wiki__layout">
        <WikiIndex id={id} />
        <main className="wiki__article" key={id}>
          <WikiHead stop={stop} id={id} heading={heading} />
          <WikiLede stop={stop} id={id} />
          <StopBody stop={stop} />
          <WikiFooter id={id} />
        </main>
      </div>
      <WikiProgress title={t(stop.body)} watch={id} />
    </div>
  )
}
