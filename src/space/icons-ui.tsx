// Control and status icons: RuneIcons painted in currentColor, aria-hidden.
import { Check, CircleAlert, Info, RotateCw, Search, SlidersHorizontal, X } from 'runeicons-react'
import { Wrap, type IconProps } from './icon'

export function SettingsIcon(props: IconProps) {
  return <Wrap Rune={SlidersHorizontal} {...props} />
}
export function CloseIcon(props: IconProps) {
  return <Wrap Rune={X} {...props} />
}
export function RetryIcon(props: IconProps) {
  return <Wrap Rune={RotateCw} {...props} />
}
export function CheckIcon(props: IconProps) {
  return <Wrap Rune={Check} {...props} />
}
export function AlertIcon(props: IconProps) {
  return <Wrap Rune={CircleAlert} {...props} />
}
export function SearchIcon(props: IconProps) {
  return <Wrap Rune={Search} {...props} />
}
export function InfoIcon(props: IconProps) {
  return <Wrap Rune={Info} {...props} />
}
