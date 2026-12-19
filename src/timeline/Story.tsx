import { background } from '../config'
import { useLocale } from '../i18n/useLocale'

/** Background: how I got here. One section of the timeline page. */
export default function Story() {
  const { t } = useLocale()
  return (
    <>
      <header className="tl__head">
        <h2 className="tl__heading">{t(background.heading)}</h2>
      </header>
      <div className="tl__prose">
        {t(background.paragraphs).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <dl className="tl__stats">
        {background.stats.map((stat) => (
          <div key={stat.value}>
            <dt>{t(stat.label)}</dt>
            <dd className="tabular">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
