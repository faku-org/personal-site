import { orgs } from '../config'
import { ui } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { ExternalIcon } from '../space/icons'
import { ICON_SMALL } from '../ui/iconSizes'

/** The umbrellas the projects are organised under. One section of the timeline page. */
export default function Orgs() {
  const { t } = useLocale()
  return (
    <>
      <header className="tl__head">
        <h2 className="tl__heading">{t(ui.orgsHeading)(orgs.length)}</h2>
        <p className="tl__blurb">{t(ui.orgsBlurb)}</p>
      </header>
      <ul className="tl__orgs glass">
        {orgs.map((org) => (
          <li key={org.id}>
            <a className="tl-org glass" href={org.url} target="_blank" rel="noopener noreferrer">
              <span className="tl-org__name">{org.name}</span>
              <span className="tl-org__purpose">{t(org.purpose)}</span>
              <ExternalIcon size={ICON_SMALL} />
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}
