// ─── Locales ───
// Spanish (rioplatense) lives at the root URLs; English under `/en/`.

export const locales = ['es', 'en'] as const

export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'es'

/** A value authored once per locale. */
export type L<T = string> = Readonly<Record<Locale, T>>

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value)
}

/** Resolves a localized value, falling back to the default locale. */
export function pick<T>(value: L<T>, locale: Locale): T {
  return value[locale] ?? value[defaultLocale]
}

/** BCP 47 tag for `<html lang>` and `hreflang`. */
export const htmlLang: L = { es: 'es-UY', en: 'en' }

/** Open Graph locale. */
export const ogLocale: L = { es: 'es_LA', en: 'en_US' }
