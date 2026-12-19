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

function Wrap({ Rune, size = 20 }: P & { Rune: ComponentType<{ size?: number }> }) {
  return (
    <span className="inline-flex shrink-0" aria-hidden="true">
      <Rune size={size} />
    </span>
  )
}

export function SettingsIcon(props: P) {
  return <Wrap Rune={SlidersHorizontal} {...props} />
}
export function CloseIcon(props: P) {
  return <Wrap Rune={X} {...props} />
}
export function ChevronLeftIcon(props: P) {
  return <Wrap Rune={ChevronLeft} {...props} />
}
export function ChevronRightIcon(props: P) {
  return <Wrap Rune={ChevronRight} {...props} />
}
export function ArrowLeftIcon(props: P) {
  return <Wrap Rune={ArrowLeft} {...props} />
}
export function ArrowRightIcon(props: P) {
  return <Wrap Rune={ArrowRight} {...props} />
}
export function ArrowUpIcon(props: P) {
  return <Wrap Rune={ArrowUp} {...props} />
}
export function ExternalIcon(props: P) {
  return <Wrap Rune={ArrowUpRight} {...props} />
}
export function MapIcon(props: P) {
  return <Wrap Rune={Compass} {...props} />
}
export function SkipIcon(props: P) {
  return <Wrap Rune={SkipForward} {...props} />
}
export function RetryIcon(props: P) {
  return <Wrap Rune={RotateCw} {...props} />
}
export function CheckIcon(props: P) {
  return <Wrap Rune={Check} {...props} />
}
export function AlertIcon(props: P) {
  return <Wrap Rune={CircleAlert} {...props} />
}
export function TimelineIcon(props: P) {
  return <Wrap Rune={History} {...props} />
}
export function BookIcon(props: P) {
  return <Wrap Rune={BookBookmark} {...props} />
}
export function MailIcon(props: P) {
  return <Wrap Rune={Mail} {...props} />
}
export function SearchIcon(props: P) {
  return <Wrap Rune={Search} {...props} />
}
export function InfoIcon(props: P) {
  return <Wrap Rune={Info} {...props} />
}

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
