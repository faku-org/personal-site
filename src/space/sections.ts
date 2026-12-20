import type { L } from '../i18n/types'
import { s } from './strings'

export type SectionId = 'quality' | 'effects' | 'motion' | 'sound'

export const SECTIONS: readonly { id: SectionId; label: L }[] = [
  { id: 'quality', label: s.sectionQuality },
  { id: 'effects', label: s.sectionEffects },
  { id: 'motion', label: s.sectionMotion },
  { id: 'sound', label: s.sectionSound },
]
