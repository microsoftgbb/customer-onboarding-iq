import { useEffect, useRef, type ReactNode } from 'react'
import { dialogTitle, isWide, type DialogEntry } from '../walkthrough/ui.ts'
import Icon from './Icon.tsx'

interface Props {
  stack: DialogEntry[]
  onClose: () => void
  onBack: () => void
  children: ReactNode
}

// One native modal dialog with a back stack, as in the click-through. Esc and the close button
// close it; the dialog's close event clears the stack.
export default function Dialog({ stack, onClose, onBack, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const top = stack.at(-1)
  const open = top !== undefined

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    if (!top) return
    const dialog = ref.current
    dialog?.scrollTo({ top: 0 })
    dialog?.querySelector<HTMLElement>('[data-close]')?.focus()
  }, [top])

  return (
    <dialog ref={ref} className={top && isWide(top) ? 'wide' : undefined} aria-labelledby="dialog-title" onClose={onClose}>
      {top && (
        <>
          <div className="dialog-head">
            {stack.length > 1 && (
              <button type="button" className="btn square quiet" aria-label="Back to the previous panel" onClick={onBack}>
                <Icon name="back" />
              </button>
            )}
            <h2 id="dialog-title">{dialogTitle(top)}</h2>
            <button type="button" className="btn square quiet" data-close aria-label="Close panel" onClick={() => ref.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          <div className="dialog-content">{children}</div>
        </>
      )}
    </dialog>
  )
}
