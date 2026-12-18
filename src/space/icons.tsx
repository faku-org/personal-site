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
  Cross,
  History,
  Mail,
  RotateCw,
  Search,
  SkipForward,
  SlidersHorizontal,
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
export const CloseIcon = wrap(Cross)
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
