// Shared wrapper for RuneIcons (outline, currentColor, aria-hidden).
import type { ComponentType } from 'react'

export type IconProps = { size?: number }

/** Shared inline icon sizes: small (16 px) and medium (18 px). */
export const ICON_SM = 16
export const ICON_MD = 18

export function Wrap({ Rune, size = 20 }: IconProps & { Rune: ComponentType<{ size?: number }> }) {
  return (
    <span className="inline-flex shrink-0" aria-hidden="true">
      <Rune size={size} />
    </span>
  )
}
