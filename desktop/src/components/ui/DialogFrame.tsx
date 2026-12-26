import { useEffect, useId, useRef, type ReactNode } from 'react'

type DialogFrameProps = {
  title: string
  description?: string
  onClose: () => void
  onSubmit: () => void
  children?: ReactNode
  /** İlk odaklanacak öğe `data-autofocus` ile işaretlenir. */
  actions: ReactNode
}

export function DialogFrame({
  title,
  description,
  onClose,
  onSubmit,
  children,
  actions,
}: DialogFrameProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    formRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()

    return () => previouslyFocused?.focus()
  }, [])

  const keepFocusInside = (event: React.KeyboardEvent) => {
    const focusable = [
      ...(formRef.current?.querySelectorAll<HTMLElement>('button:enabled, input:enabled') ?? []),
    ]
    const edge = event.shiftKey ? focusable[0] : focusable.at(-1)

    if (document.activeElement === edge) {
      event.preventDefault()
      ;(event.shiftKey ? focusable.at(-1) : focusable[0])?.focus()
    }
  }

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="presentation"
      onMouseDown={onClose}
    >
      <form
        ref={formRef}
        className="w-full max-w-md rounded-xl border border-border bg-surface-raised p-5 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          } else if (event.key === 'Tab') {
            keepFocusInside(event)
          }
        }}
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <h3 id={titleId} className="text-base font-semibold text-text">
          {title}
        </h3>
        {description ? (
          <p id={descriptionId} className="mt-1 text-sm break-words text-text-muted">
            {description}
          </p>
        ) : null}
        {children ? <div className="mt-4">{children}</div> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>
      </form>
    </div>
  )
}
