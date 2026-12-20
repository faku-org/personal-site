// Navigation and direction icons: RuneIcons painted in currentColor, aria-hidden.
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Compass,
  ChevronLeft,
  ChevronRight,
  SkipForward,
} from 'runeicons-react'
import { Wrap, type IconProps } from './icon'

export function ChevronLeftIcon(props: IconProps) {
  return <Wrap Rune={ChevronLeft} {...props} />
}
export function ChevronRightIcon(props: IconProps) {
  return <Wrap Rune={ChevronRight} {...props} />
}
export function ArrowLeftIcon(props: IconProps) {
  return <Wrap Rune={ArrowLeft} {...props} />
}
export function ArrowRightIcon(props: IconProps) {
  return <Wrap Rune={ArrowRight} {...props} />
}
export function ArrowUpIcon(props: IconProps) {
  return <Wrap Rune={ArrowUp} {...props} />
}
export function ExternalIcon(props: IconProps) {
  return <Wrap Rune={ArrowUpRight} {...props} />
}
export function MapIcon(props: IconProps) {
  return <Wrap Rune={Compass} {...props} />
}
export function SkipIcon(props: IconProps) {
  return <Wrap Rune={SkipForward} {...props} />
}
