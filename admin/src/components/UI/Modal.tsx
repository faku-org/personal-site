/**
 * /admin/src/components/UI/Modal.tsx
 * Native modal <dialog>: named by its title, Escape and backdrop click close it,
 * focus is trapped by the browser and returns to the opener on close.
 * A child marked data-autofocus takes focus when the dialog opens.
 *
 * Dependencies: react
 */

import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import './Modal.css'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

export default function Modal({ open, onClose, title, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  // The dialog has no padding, so a click whose target is the dialog itself landed on the ::backdrop.
  // Pointer-only shortcut: the keyboard closes the dialog with Escape (onCancel).
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const handleBackdrop = (event: MouseEvent) => {
      if (event.target === dialog) onClose()
    }
    dialog.addEventListener('click', handleBackdrop)
    return () => dialog.removeEventListener('click', handleBackdrop)
  }, [onClose])

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="modal__inner">
        <h2 id={titleId} className="modal__title">
          {title}
        </h2>
        <div className="modal__body">{open && children}</div>
      </div>
    </dialog>
  )
}
