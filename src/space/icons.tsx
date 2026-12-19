// UI icons: RuneIcons (house set), outline style, painted in currentColor. Rune components take only `size`,
// so each one is wrapped in an aria-hidden span: every icon here sits next to a text label or inside a
// control that carries its own name.

import type { ComponentType } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookBookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Compass,
  History,
  Info,
  Mail,
  RotateCw,
  Search,
  SkipForward,
  SlidersHorizontal,
  X,
} from 'runeicons-react'

type P = { size?: number }

function wrap(Rune: ComponentType<{ size?: number }>) {
  const Icon = ({ size = 20 }: P) => (
    <span className="inline-flex shrink-0" aria-hidden="true">
      <Rune size={size} />
    </span>
  )
  return Icon
}

export const SettingsIcon = wrap(SlidersHorizontal)
export const CloseIcon = wrap(X)
export const ChevronLeftIcon = wrap(ChevronLeft)
export const ChevronRightIcon = wrap(ChevronRight)
export const ArrowLeftIcon = wrap(ArrowLeft)
export const ArrowRightIcon = wrap(ArrowRight)
export const ArrowUpIcon = wrap(ArrowUp)
export const ExternalIcon = wrap(ArrowUpRight)
export const MapIcon = wrap(Compass)
export const SkipIcon = wrap(SkipForward)
export const RetryIcon = wrap(RotateCw)
export const CheckIcon = wrap(Check)
export const AlertIcon = wrap(CircleAlert)
export const TimelineIcon = wrap(History)
export const BookIcon = wrap(BookBookmark)
export const MailIcon = wrap(Mail)
export const SearchIcon = wrap(Search)
export const InfoIcon = wrap(Info)

/** Open book with text lines: the text-first wiki. */
export const WikiIcon = ({ size = 20 }: P) => (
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
