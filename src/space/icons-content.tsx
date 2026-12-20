// Content icons (timeline, book, mail, wiki): RuneIcons and inline SVG, aria-hidden.
import { BookBookmark, History, Mail } from 'runeicons-react'
import { Wrap, type IconProps } from './icon'

export function TimelineIcon(props: IconProps) {
  return <Wrap Rune={History} {...props} />
}
export function BookIcon(props: IconProps) {
  return <Wrap Rune={BookBookmark} {...props} />
}
export function MailIcon(props: IconProps) {
  return <Wrap Rune={Mail} {...props} />
}

/** Open book with text lines: the text-first wiki. */
export const WikiIcon = ({ size = 20 }: IconProps) => (
  <span className="inline-flex shrink-0" aria-hidden="true">
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5z" />
      <path d="M8 7h8M8 10.5h6" />
    </svg>
  </span>
)
