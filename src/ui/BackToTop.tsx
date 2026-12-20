import { useEffect, useState } from 'react'
import { ui } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { ArrowUpIcon } from '../space/icons'
import { ICON_DEFAULT } from './iconSizes'

/** Appears after the first screen of a long page; takes the reader back up. */
export default function BackToTop() {
  const { t } = useLocale()
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const on = () => setShown(window.scrollY > window.innerHeight * 0.9)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  if (!shown) return null
  return (
    <button
      type="button"
      className="btn btn--icon glass back-to-top"
      onClick={() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
      }}
      aria-label={t(ui.backToTop)}
    >
      <ArrowUpIcon size={ICON_DEFAULT} />
    </button>
  )
}
