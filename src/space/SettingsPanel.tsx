import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { useLocale } from '../i18n/useLocale'
import { CloseIcon } from './icons'
import { autosave } from './scene'
import { ResetAll, SaveState } from './SettingsControls'
import { SectionBody } from './SettingsSections'
import { SECTIONS, type SectionId } from './sections'
import { s } from './strings'

const TAB_STEPS: Record<string, (index: number, count: number) => number> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (index - 1 + count) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
}

function handleTabKey(
  e: KeyboardEvent<HTMLDivElement>,
  section: SectionId,
  tabIds: string,
  select: (id: SectionId) => void,
) {
  const step = TAB_STEPS[e.key]
  if (!step) return
  e.preventDefault()
  const index = SECTIONS.findIndex((x) => x.id === section)
  const next = SECTIONS[step(index, SECTIONS.length)]!.id
  select(next)
  document.getElementById(`${tabIds}-tab-${next}`)?.focus()
}

/** Native modal open/close kept in sync with React state. */
function useDialogElement(open: boolean): RefObject<HTMLDialogElement | null> {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])
  // Leaving with a write still pending: send it now.
  useEffect(() => {
    if (!open) autosave.flush()
  }, [open])
  return dialog
}

/** Clicking the dialog backdrop (the dialog itself, outside the frame) closes it. */
function useDialogBackdrop(
  dialog: RefObject<HTMLDialogElement | null>,
  onClose: () => void,
  open: boolean,
) {
  useEffect(() => {
    const d = dialog.current
    if (!d || !open) return
    const onClick = (e: MouseEvent) => {
      if (e.target === d) onClose()
    }
    d.addEventListener('click', onClick)
    return () => d.removeEventListener('click', onClick)
  }, [dialog, onClose, open])
}

function SettingsHeader({ titleId, onClose }: { titleId: string; onClose: () => void }) {
  const { t } = useLocale()
  return (
    <header className="settings__head">
      <h2 id={titleId} className="settings__title">
        {t(s.settingsTitle)}
      </h2>
      <button
        type="button"
        className="btn btn--quiet btn--icon glass"
        onClick={onClose}
        aria-label={t(s.settingsClose)}
      >
        <CloseIcon />
      </button>
    </header>
  )
}

function SettingsNav({
  tabIds,
  section,
  onSelect,
}: {
  tabIds: string
  section: SectionId
  onSelect: (id: SectionId) => void
}) {
  const { t } = useLocale()
  return (
    <div
      className="settings__nav"
      role="tablist"
      aria-label={t(s.settingsSections)}
      aria-orientation="vertical"
      onKeyDown={(e) => handleTabKey(e, section, tabIds, onSelect)}
    >
      {SECTIONS.map((x) => (
        <button
          key={x.id}
          id={`${tabIds}-tab-${x.id}`}
          type="button"
          role="tab"
          className="menu-item"
          aria-selected={section === x.id}
          aria-controls={`${tabIds}-panel`}
          tabIndex={section === x.id ? 0 : -1}
          onClick={() => onSelect(x.id)}
        >
          {t(x.label)}
        </button>
      ))}
    </div>
  )
}

/**
 * Scene settings. One section at a time, chosen from a left index (desktop) or tabs (phone).
 * Every control saves itself: the scene applies it at once and the write to this device is
 * debounced, with its state shown at the bottom (Guardando… / Guardado / error with Reintentar).
 */
export default function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLocale()
  const [section, setSection] = useState<SectionId>('quality')
  const tabIds = useId()
  const dialog = useDialogElement(open)
  useDialogBackdrop(dialog, onClose, open)

  return (
    <dialog
      ref={dialog}
      className="settings"
      aria-labelledby={`${tabIds}-title`}
      onClose={onClose}
      onCancel={onClose}
    >
      {open && (
        <div className="settings__frame glass">
          <SettingsHeader titleId={`${tabIds}-title`} onClose={onClose} />
          <SettingsNav tabIds={tabIds} section={section} onSelect={setSection} />
          <div
            id={`${tabIds}-panel`}
            className="settings__section"
            role="tabpanel"
            aria-labelledby={`${tabIds}-tab-${section}`}
            key={section}
          >
            <SectionBody id={section} />
          </div>
          <footer className="settings__foot">
            <SaveState />
            <p className="settings__privacy">{t(s.privacy)}</p>
            <ResetAll />
          </footer>
        </div>
      )}
    </dialog>
  )
}
